import React, { useEffect, useRef, useState } from 'react';
import { CButton } from '@coreui/react';
import { FaArrowLeft, FaInfoCircle, FaFileInvoice, FaPlus } from 'react-icons/fa';
import { useNavigate } from 'react-router-dom';
import { toast } from 'react-toastify';
import scanInvoiceImg from '../../assets/images/scaninvoice.png';
import API from '../../api';
import '../../assets/CSS/scaninvoice.css';

const GateExit = () => {
    const scanRef = useRef(null);
    const isProcessing = useRef(false);
    const navigate = useNavigate();
    const pendingAddTimeout = useRef(null);
    const [scanValue, setScanValue] = useState('');
    const [scannedData, setScannedData] = useState(null);
    const [isLoading, setIsLoading] = useState(false);

    const cancelPendingAdd = () => {
        if (pendingAddTimeout.current) {
            clearTimeout(pendingAddTimeout.current);
            pendingAddTimeout.current = null;
        }
    };

    useEffect(() => {
        return () => cancelPendingAdd();
    }, []);

    useEffect(() => {
        const timer = setTimeout(() => {
            scanRef.current?.focus();
        }, 100);

        return () => clearTimeout(timer);
    }, []);

    // Keeps focus locked on the scanner input and blocks any
    // modifier-combined keystroke outright, everywhere — same protection
    // as ScanInvoice/PartScan. Legitimate scan data is just plain
    // characters plus Tab/Enter; a scanner should never need Ctrl/Alt/Meta
    // held down. If one shows up, it's a misfire (e.g. a keyboard-layout
    // mismatch translating a raw barcode control byte into a shortcut)
    // and the safest thing to do is swallow it before the browser can
    // act on it.
    //
    // Caveat: best-effort only. Chrome reserves some shortcuts (Ctrl+T,
    // Ctrl+N, Ctrl+W) at browser level; page JavaScript cannot intercept
    // those. The real fix is on the scanner side (correct USB keyboard
    // layout, or USB-CDC/serial mode).
    useEffect(() => {
        const handleGlobalKeydown = (e) => {
            if (e.ctrlKey || e.metaKey || e.altKey) {
                e.preventDefault();
                e.stopPropagation();
                if (document.activeElement !== scanRef.current) {
                    scanRef.current?.focus();
                }
                return;
            }

            const active = document.activeElement;
            if (active === scanRef.current) return;

            // Never let Tab move focus away from the scanner — scanners send
            // Tab as a field separator, and losing focus mid-scan drops/
            // corrupts whatever character arrives next.
            if (e.key === 'Tab') {
                e.preventDefault();
                scanRef.current?.focus();
                return;
            }

            if (['INPUT', 'TEXTAREA', 'SELECT'].includes(active?.tagName) && active !== scanRef.current) {
                return;
            }

            e.preventDefault();
            scanRef.current?.focus();
        };

        document.addEventListener('keydown', handleGlobalKeydown, true);
        return () => document.removeEventListener('keydown', handleGlobalKeydown, true);
    }, []);

    // Clears both the uncontrolled DOM input and the mirrored display state.
    // Also cancels any pending Enter-triggered Add so it can't fire later
    // against an input that's already been reset.
    const clearScanInput = () => {
        cancelPendingAdd();
        if (scanRef.current) scanRef.current.value = '';
        setScanValue('');
    };

    // ------------------------------------------------------------------
    // Invoice number extraction
    //
    // Barcode layout (per spec, fields are fused with no fixed delimiter):
    //   SHOP CODE (2) + PO NUMBER (10) + PART NUMBER (9-11, starts "28")
    //   + INVOICE NUMBER (10 digits) + DATE + AMOUNTS + TARIFF ...
    //
    // Some customers' barcodes (or scanner configs) leave a stray space
    // between fields, e.g. "AC480192466328700K6150 1072613225...". The old
    // code read the 10 characters right after the part number WITHOUT
    // allowing for that space, so the match failed, and the last-resort
    // "any 8-13 digits" fallback then returned a slice of the PO number
    // ("4801924663287") as the invoice number.
    //
    // Fix:
    //   1) Tariff-anchored path (when the tariff survived as its own token).
    //   2) Structure-anchored path on the whitespace-stripped scan:
    //      12-char header + part number ("28...") + 10-digit invoice.
    //      Part-number length is found by trial (10, then 11, then 9),
    //      accepting the length that is immediately followed by 10 digits.
    //   3) No guessing. If nothing matches, return null so the user sees
    //      "Invoice number not found in scan" instead of a wrong lookup.
    // ------------------------------------------------------------------
    const TARIFF_PATTERN = /^\d{4}\.\d{2}\.\d{3}\.\d{2}$/;
    const PART_NUMBER_PREFIX = '28';
    const PART_LENGTHS_TO_TRY = [10, 11, 9];

    const extractInvoiceNo = (raw) => {
        const clean = raw
            .replace(/\r/g, '')
            .replace(/\$/g, '')
            .replace(/\s+/g, ' ')
            .trim();

        // 1) Tariff-anchored: the token three before the tariff token
        //    carries the invoice number as its trailing 10 digits.
        const tokens = clean.split(/\s+/).filter(Boolean);
        const tariffIdx = tokens.findIndex((t) => TARIFF_PATTERN.test(t));

        if (tariffIdx >= 3) {
            const invoiceMatch = tokens[tariffIdx - 3].match(/\d{10}$/);
            if (invoiceMatch) return invoiceMatch[0];
        }

        // 2) Structure-anchored, ignoring ALL whitespace so a stray space
        //    anywhere between fields cannot break the match.
        const compact = clean.replace(/\s+/g, '');
        for (const partLen of PART_LENGTHS_TO_TRY) {
            const re = new RegExp(
                `[A-Za-z0-9]{2}\\d{10}${PART_NUMBER_PREFIX}[A-Za-z0-9]{${partLen - PART_NUMBER_PREFIX.length}}(\\d{10})`
            );
            const m = compact.match(re);
            if (m) return m[1];
        }

        // 3) Nothing recognizable — do not guess.
        return null;
    };

    const processBarcode = async (raw) => {
        if (isProcessing.current) return;
        const invoiceNo = extractInvoiceNo(raw);
        if (!invoiceNo) {
            toast.error('Invoice number not found in scan');
            clearScanInput();
            scanRef.current?.focus();
            return;
        }
        isProcessing.current = true;
        setIsLoading(true);
        try {
            const user = JSON.parse(
                sessionStorage.getItem('user') || '{}'
            );
            const res = await API.post('/gateexit/scan', {
                invoiceNo,
                userId: user.id ?? 0
            });

            setScannedData({
                invoiceNo: res.data?.invoiceNo || '',
                despatchId: res.data?.despatchId || '',
                customerName: res.data?.customerName || '',
                totalQty: res.data?.totalQty || 0,
                exitTime: res.data?.exitTime || ''
            });

            toast.success(
                res.data.message || 'Gate Exit recorded'
            );

            clearScanInput();
            setTimeout(() => {
                navigate('/mobiletransaction/ScanInvoice');
            }, 2000);
        } catch (err) {
            const msg = err?.response?.data;

            // Backend returns either a plain string or:
            // { message: '...' }
            // Show the actual validation message to the user.
            toast.error(
                typeof msg === 'string'
                    ? msg
                    : msg?.message || 'Scan failed. Try again.'
            );

            // Clear the box after a failed scan so the next scan doesn't
            // get appended to the old value.
            clearScanInput();
        } finally {
            isProcessing.current = false;
            setIsLoading(false);
            scanRef.current?.focus();
        }
    };

    // Scanning just fills the box (via keystrokes from the scanner); the
    // user reviews it and clicks "Add" (or Enter, after the debounce in
    // onKeyDown settles) to submit it for gate exit.
    const handleScanInputChange = (e) => {
        setScanValue(e.target.value);
    };

    const handleAddClick = async () => {
        // Cancel any timer scheduled by a debounced Enter — this can be
        // called directly (manual button tap) while one is still pending,
        // and letting both fire would double-process.
        cancelPendingAdd();

        // Read straight from the DOM (source of truth for the uncontrolled
        // input) rather than the mirrored state.
        const value = (scanRef.current?.value || '').trim();
        if (!value) {
            toast.warning('Please scan invoice');
            scanRef.current?.focus();
            return;
        }
        await processBarcode(value);
    };

    return (
        <div className="scan-container">
            <div className="scan-header">
                <div>
                    <h3>GATE EXIT</h3>
                    <p>Scan and verify Invoice</p>
                </div>
                <div
                    className="mobility-back-icon"
                    onClick={() => navigate(-1)}
                    title="Back"
                >
                    <FaArrowLeft />
                </div>
            </div>
            <div className="scan-body">
                <div
                    className={`scanner-box ${scanValue ? 'has-value' : ''} ${isLoading ? 'gate-exit-scanning' : ''}`}
                    onClick={() => {
                        if (!isLoading) scanRef.current?.focus();
                    }}
                >
                    {scanValue ? (
                        <div className="scanned-value-display">{scanValue}</div>
                    ) : (
                        <>
                            <img
                                src={scanInvoiceImg}
                                alt="Gate Exit Scan"
                                className="scanner-image"
                            />
                            <div className="scan-cursor" />
                        </>
                    )}
                    <input
                        ref={scanRef}
                        type="text"
                        className="scanner-input"
                        autoFocus
                        autoComplete="off"

                        onBlur={() =>
                            setTimeout(
                                () => scanRef.current?.focus(),
                                150
                            )
                        }
                        onChange={handleScanInputChange}
                        onKeyDown={(e) => {
                            // Second layer of the same guard as the global
                            // handler — fires directly on the focused element.
                            if (e.ctrlKey || e.metaKey || e.altKey) {
                                // A stray modifier mid-scan means more of the
                                // same scan burst is still coming.
                                cancelPendingAdd();
                                e.preventDefault();
                                return;
                            }
                            if (e.key === 'Tab') {
                                // Scanners send Tab as a field separator, not
                                // a focus-nav key. Block focus movement, and
                                // cancel any pending Enter-triggered submit
                                // since more of the scan is coming.
                                cancelPendingAdd();
                                e.preventDefault();
                                return;
                            }
                            if (e.key === 'Enter') {
                                // A scanner's final Enter and an embedded \r\n
                                // inside the payload look identical when this
                                // fires. So schedule the Add and only let it
                                // run if no further characters arrive shortly
                                // after (any further keystroke cancels it in
                                // the fallthrough below).
                                e.preventDefault();
                                cancelPendingAdd();
                                pendingAddTimeout.current = setTimeout(() => {
                                    pendingAddTimeout.current = null;
                                    handleAddClick();
                                }, 150); // tune 100–250ms against real scan timing if needed
                                return;
                            }

                            // Any ordinary character key means the scan is
                            // still in progress — cancel a pending
                            // Enter-triggered submit so it doesn't fire
                            // mid-payload and truncate the value.
                            cancelPendingAdd();
                        }}
                    />
                </div>

                <div className="scan-add-row">
                    <CButton
                        className="scan-add-btn"
                        color="primary"
                        disabled={!scanValue.trim() || isLoading}
                        onClick={handleAddClick}
                    >
                        {isLoading ? (
                            <>
                                <span
                                    className="gate-exit-spinner"
                                    aria-hidden="true"
                                />
                                <span style={{ marginLeft: '8px' }}>
                                    Processing...
                                </span>
                            </>
                        ) : (
                            <>
                                <FaPlus />
                                <span style={{ marginLeft: '6px' }}>
                                    Add
                                </span>
                            </>
                        )}
                    </CButton>
                </div>

                {isLoading ? (
                    <div
                        className="info-box gate-exit-processing-box"
                        role="status"
                        aria-live="polite"
                    >
                        <span
                            className="gate-exit-spinner gate-exit-spinner-blue"
                            aria-hidden="true"
                        />
                        <div style={{ flex: 1 }}>
                            <span
                                style={{
                                    display: 'block',
                                    fontWeight: 600,
                                    marginBottom: '3px'
                                }}
                            >
                                Processing Gate Exit...
                            </span>
                            <span
                                style={{
                                    display: 'block',
                                    fontSize: '12px',
                                    opacity: 0.8
                                }}
                            >
                                Validating invoice and user. Please wait...
                            </span>
                            <div
                                className="gate-exit-progress-track"
                                aria-hidden="true"
                            >
                                <div className="gate-exit-progress-bar" />
                            </div>
                        </div>
                    </div>
                ) : (
                    <div className="info-box">
                        <FaInfoCircle className="info-icon" />
                        <span>
                            Scan the Invoice for Gate Exit
                        </span>
                    </div>
                )}

                {scannedData && (
                    <div style={{ maxWidth: '100%', marginTop: '20px' }}>

                        {/* Card Header */}
                        <div style={{
                            background: '#0b43b5',
                            padding: '1.25rem 1.5rem',
                            borderRadius: '12px 12px 0 0',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '12px'
                        }}>
                            <div style={{
                                width: 38, height: 38, borderRadius: 8,
                                background: 'rgba(255,255,255,0.15)',
                                display: 'flex', alignItems: 'center', justifyContent: 'center'
                            }}>
                                <FaFileInvoice color="#fff" size={18} />
                            </div>
                            <div>
                                <p style={{ margin: 0, fontSize: 11, color: 'rgba(255,255,255,0.65)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>Gate Exit — Scanned</p>
                                <p style={{ margin: 0, fontSize: 15, fontWeight: 500, color: '#fff' }}>Invoice Details</p>
                            </div>
                            <span style={{
                                marginLeft: 'auto', fontSize: 11,
                                background: 'rgba(255,255,255,0.18)', color: '#fff',
                                padding: '3px 10px', borderRadius: 99, fontWeight: 500
                            }}>✓ Verified</span>
                        </div>

                        {/* Card Body */}
                        <div style={{
                            background: '#fff',
                            border: '1px solid #e5eaf5',
                            borderTop: 'none',
                            borderRadius: '0 0 12px 12px',
                            overflow: 'hidden'
                        }}>
                            {/* Row 1 — Invoice + Dispatch */}
                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', borderBottom: '1px solid #eef2f7' }}>
                                <div style={{ padding: '1rem 1.25rem', borderRight: '1px solid #eef2f7' }}>
                                    <p style={{ margin: '0 0 4px', fontSize: 11, color: '#888' }}>Invoice no</p>
                                    <p style={{ margin: 0, fontSize: 15, fontWeight: 500, color: '#0b43b5', fontFamily: 'monospace' }}>{scannedData.invoiceNo}</p>
                                </div>
                                <div style={{ padding: '1rem 1.25rem' }}>
                                    <p style={{ margin: '0 0 4px', fontSize: 11, color: '#888' }}>Dispatch ID</p>
                                    <p style={{ margin: 0, fontSize: 15, fontWeight: 500, color: '#0b43b5', fontFamily: 'monospace' }}>{scannedData.despatchId}</p>
                                </div>
                            </div>

                            {/* Row 2 — Customer */}
                            <div style={{ padding: '1rem 1.25rem', borderBottom: '1px solid #eef2f7', display: 'flex', alignItems: 'center', gap: 12 }}>
                                <div style={{
                                    width: 36, height: 36, borderRadius: '50%',
                                    background: '#dbe8ff', color: '#0b43b5',
                                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                                    fontSize: 12, fontWeight: 500, flexShrink: 0
                                }}>
                                    {scannedData.customerName?.slice(0, 2).toUpperCase()}
                                </div>
                                <div>
                                    <p style={{ margin: '0 0 2px', fontSize: 11, color: '#888' }}>Customer</p>
                                    <p style={{ margin: 0, fontSize: 14, fontWeight: 500, color: '#111' }}>{scannedData.customerName}</p>
                                </div>
                            </div>

                            {/* Row 3 — Qty + Exit Time */}
                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr' }}>
                                <div style={{ padding: '1rem 1.25rem', borderRight: '1px solid #eef2f7' }}>
                                    <p style={{ margin: '0 0 4px', fontSize: 11, color: '#888' }}>Total qty</p>
                                    <p style={{ margin: 0, fontSize: 22, fontWeight: 500, color: '#0b43b5' }}>{scannedData.totalQty}</p>
                                </div>
                                <div style={{ padding: '1rem 1.25rem' }}>
                                    <p style={{ margin: '0 0 4px', fontSize: 11, color: '#888' }}>Exit time</p>
                                    <p style={{ margin: 0, fontSize: 13, fontWeight: 500, color: '#111' }}>{scannedData.exitTime?.split(' ')[0]}</p>
                                    <p style={{ margin: '2px 0 0', fontSize: 12, color: '#888' }}>{scannedData.exitTime?.split(' ')[1]}</p>
                                </div>
                            </div>
                        </div>
                    </div>
                )}

            </div>
        </div>
    );
};

export default GateExit;
