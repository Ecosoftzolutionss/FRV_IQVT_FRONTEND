
import React, { useEffect, useRef, useState } from 'react';
import {
    FaBox,
    FaBarcode,
    FaCheckCircle,
    FaPrint,
    FaTrash,
    FaSearch,
    FaSignOutAlt,
    FaCube,
    FaTimes,
    FaExclamationTriangle,
} from 'react-icons/fa';


import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { CSpinner } from '@coreui/react';
import { QRCodeSVG } from 'qrcode.react';
import CompanyLogo from '../../assets/images/labelimage.png';

import API from '../../api';
import '../../assets/CSS/mobileboxlabelgeneration.css';

import {
    initializeScanAudio,
    playSuccessSound,
    playErrorSound,
    playWarningSound
} from '../../utils/scanSound';

const MobileBoxLabelGeneration = () => {
    const navigate = useNavigate();
    const barcodeRef = useRef(null);
    const scanInProgressRef = useRef(false);
    const scanTimerRef = useRef(null);

    const [boxes, setBoxes] = useState([]);
    const [selectedBoxId, setSelectedBoxId] = useState('');

    const [partNumber, setPartNumber] = useState('');
    const [partName, setPartName] = useState('');
    const [uom, setUom] = useState('');

    const [stuffQuantity, setStuffQuantity] = useState(10);
    const [sessionQuantity, setSessionQuantity] = useState(10);
    const [sessionId, setSessionId] = useState(null);

    const [barcode, setBarcode] = useState('');
    const [scannedParts, setScannedParts] = useState([]);
    const [searchText, setSearchText] = useState('');

    const [loading, setLoading] = useState(true);
    const [scanLoading, setScanLoading] = useState(false);
    const [generateLoading, setGenerateLoading] = useState(false);

    const [status, setStatus] = useState('Loading...');
    const [statusType, setStatusType] = useState('waiting');

    const [generatedLabel, setGeneratedLabel] = useState(null);
    const [showGeneratedModal, setShowGeneratedModal] = useState(false);
    const [showBoxChangeModal, setShowBoxChangeModal] = useState(false);
const [pendingBoxId, setPendingBoxId] = useState('');

    // ------------------------------------
    // ERROR MESSAGE
    // ------------------------------------

    const getErrorMessage = (error) => {
        const data = error?.response?.data;

        if (typeof data === 'string') return data;

        return (
            data?.message ||
            data?.detail ||
            error?.message ||
            'Something went wrong'
        );
    };

    // ------------------------------------
    // CREATE SCANNING SESSION
    // ------------------------------------

    const createSession = async (boxId, quantity) => {
        try {
            const response = await API.post(
                '/box-label-generation/sessions',
                {
                    boxId: Number(boxId),
                    stuffQuantity: Number(quantity),
                }
            );

            const data = response.data;

            setSessionId(data.sessionId ?? data.SessionId);
            setSessionQuantity(data.stuffQuantity ?? data.StuffQuantity);

            const box = data.box ?? data.Box;

            setPartNumber(box?.partNumber ?? box?.PartNumber ?? '');
            setPartName(box?.partName ?? box?.PartName ?? '');
            setUom(box?.uomName ?? box?.UomName ?? '');

            setScannedParts([]);
            setStatus('Ready to scan...');
            setStatusType('ready');

            setTimeout(() => barcodeRef.current?.focus(), 100);

            return true;
        } catch (error) {
            setStatus(getErrorMessage(error));
            setStatusType('error');
            return false;
        }
    };

    // ------------------------------------
    // LOAD BOX MASTER
    // ------------------------------------

    useEffect(() => {
        const loadBoxes = async () => {
            try {
                setLoading(true);

                const response = await API.get(
                    '/box-label-generation/boxes'
                );

                const data = response.data || [];

                setBoxes(data);

                if (data.length > 0) {
                    const firstBox = data[0];

                    const boxId = firstBox.boxId ?? firstBox.BoxId;
                    const quantity =
                        firstBox.stuffQuantity ??
                        firstBox.StuffQuantity ??
                        1;

                    setSelectedBoxId(String(boxId));
                    setStuffQuantity(quantity);

                    await createSession(boxId, quantity);
                } else {
                    setStatus('No active Box Master records found');
                    setStatusType('error');
                }
            } catch (error) {
                setStatus(getErrorMessage(error));
                setStatusType('error');
            } finally {
                setLoading(false);
            }
        };

        loadBoxes();
    }, []);

    // ------------------------------------
    // SELECT BOX
    // ------------------------------------

   
const changeBox = async (boxId) => {
    try {
        setLoading(true);

        // Close the previous scanning session
        if (sessionId) {
            await API.delete(
                `/box-label-generation/sessions/${sessionId}`
            );
        }

        const selectedBox = boxes.find(
            (x) =>
                String(x.boxId ?? x.BoxId) === String(boxId)
        );

        if (!selectedBox) return;

        const quantity =
            selectedBox.stuffQuantity ??
            selectedBox.StuffQuantity ??
            1;

        setSelectedBoxId(String(boxId));
        setStuffQuantity(quantity);
        setScannedParts([]);
        setGeneratedLabel(null);
        setBarcode('');

        // Create new scanning session
        await createSession(boxId, quantity);

    } catch (error) {
        setStatus(getErrorMessage(error));
        setStatusType('error');
    } finally {
        setLoading(false);
    }
};

// BOX CHANGE EVENT
const handleBoxChange = async (e) => {
    const boxId = e.target.value;

    if (!boxId || boxId === selectedBoxId) return;

    if (scannedParts.length > 0) {
        setPendingBoxId(boxId);
        setShowBoxChangeModal(true);
        return;
    }

    await changeBox(boxId);
};

// CONFIRM BOX CHANGE
const confirmBoxChange = async () => {
    const boxId = pendingBoxId;

    setShowBoxChangeModal(false);
    setPendingBoxId('');

    if (boxId) {
        await changeBox(boxId);
    }
};

// CANCEL BOX CHANGE
const cancelBoxChange = () => {
    setShowBoxChangeModal(false);
    setPendingBoxId('');
};


    // ------------------------------------
    // UPDATE STUFF QUANTITY
    // ------------------------------------

    const updateQuantity = async () => {
        const quantity = Number(stuffQuantity);

        if (!sessionId || !quantity || quantity <= 0) {
            setStatus('Please enter a valid Stuff Quantity');
            setStatusType('error');
            return false;
        }

        if (quantity < scannedParts.length) {
            setStatus(
                `Quantity cannot be less than scanned count (${scannedParts.length})`
            );
            setStatusType('error');
            return false;
        }

        if (quantity === sessionQuantity) return true;

        try {
            await API.put(
                `/box-label-generation/sessions/${sessionId}/quantity`,
                {
                    stuffQuantity: quantity,
                }
            );

            setSessionQuantity(quantity);
            return true;
        } catch (error) {
            setStatus(getErrorMessage(error));
            setStatusType('error');
            return false;
        }
    };

    // ------------------------------------
    // SCAN BARCODE
    // ------------------------------------

    const handleScan = async (e, barcodeValue = barcode) => {
        e?.preventDefault();

        if (scanTimerRef.current) {
            clearTimeout(scanTimerRef.current);
            scanTimerRef.current = null;
        }

        const scannedBarcode = String(barcodeValue || '').trim();

        // Prevent empty scans and duplicate Enter events from the scanner.
        if (!scannedBarcode || scanInProgressRef.current) return;

        if (!sessionId) {
            setStatus('Scanning session is not available');
            setStatusType('error');
            playErrorSound();
            return;
        }

        if (scannedParts.length >= Number(stuffQuantity)) {
            setStatus('Required Stuff Quantity completed');
            setStatusType('error');
            playWarningSound();
            setBarcode('');
            setTimeout(() => barcodeRef.current?.focus(), 100);
            return;
        }

        scanInProgressRef.current = true;
        setScanLoading(true);
        setStatus('Validating barcode...');
        setStatusType('waiting');

        try {
            // Update quantity before scanning if it was changed.
            const quantityUpdated = await updateQuantity();

            if (!quantityUpdated) {
                playErrorSound();
                return;
            }

            const response = await API.post(
                '/box-label-generation/scan',
                {
                    sessionId,
                    barcode: scannedBarcode,
                }
            );

            const data = response.data || {};

            setScannedParts(data.scans || []);
            setBarcode('');
            setStatus(data.message || 'Scan successful');
            setStatusType('ready');
            playSuccessSound();
        } catch (error) {
            const errorMessage = getErrorMessage(error);

            if (/already|duplicate/i.test(errorMessage)) {
                playWarningSound();
            } else {
                playErrorSound();
            }

            setStatus(errorMessage);
            setStatusType('error');
            setBarcode('');
        } finally {
            if (scanTimerRef.current) {
                clearTimeout(scanTimerRef.current);
                scanTimerRef.current = null;
            }
            scanInProgressRef.current = false;
            setScanLoading(false);

            // Keep the scanner input ready for the next QR/barcode.
            setTimeout(() => {
                if (barcodeRef.current) {
                    barcodeRef.current.focus();
                    barcodeRef.current.select();
                }
            }, 150);
        }
    };

    // ------------------------------------
    // AUTOMATIC SCANNER INPUT HANDLING
    // Supports scanners with Enter, Tab, or no suffix.
    // Most scanners type the QR value quickly; when input
    // remains unchanged for 300ms, process it automatically.
    // ------------------------------------

    const handleBarcodeChange = (e) => {
        const value = e.target.value;
        setBarcode(value);

        if (scanTimerRef.current) {
            clearTimeout(scanTimerRef.current);
        }

        if (!value.trim() || value.trim().length < 5) return;

        scanTimerRef.current = setTimeout(() => {
            handleScan(null, value);
        }, 300);
    };

    // Clear any pending scan timer when this page unmounts.
    useEffect(() => {
        return () => {
            if (scanTimerRef.current) {
                clearTimeout(scanTimerRef.current);
            }
        };
    }, []);

    // ------------------------------------
    // DELETE SCANNED PART
    // ------------------------------------

    const handleDeleteScan = async (scanId) => {
        if (!window.confirm('Remove this scanned part?')) return;

        try {
            const response = await API.delete(
                `/box-label-generation/sessions/${sessionId}/scans/${scanId}`
            );

            setScannedParts(response.data.scans || []);

            setStatus('Scanned part removed successfully');
            setStatusType('ready');

            barcodeRef.current?.focus();
        } catch (error) {
            setStatus(getErrorMessage(error));
            setStatusType('error');
        }
    };

    // ------------------------------------
    // CLEAR SESSION
    // ------------------------------------

    const handleClear = async () => {
        if (!sessionId) return;

        if (
            !window.confirm(
                'Are you sure you want to clear all scanned parts?'
            )
        ) {
            return;
        }

        try {
            setLoading(true);

            await API.delete(
                `/box-label-generation/sessions/${sessionId}`
            );

            setScannedParts([]);
            setBarcode('');
            setGeneratedLabel(null);

            // Create a fresh session for the selected box.
            await createSession(selectedBoxId, stuffQuantity);

        } catch (error) {
            setStatus(getErrorMessage(error));
            setStatusType('error');
        } finally {
            setLoading(false);
        }
    };

    // ------------------------------------
    // GENERATE BOX LABEL
    // ------------------------------------

    const handleGenerate = async () => {
        if (!sessionId) {
            setStatus('Scanning session not available');
            setStatusType('error');
            return;
        }

        if (scannedParts.length !== Number(stuffQuantity)) {
            setStatus(
                `Required ${stuffQuantity} scans. Completed ${scannedParts.length}`
            );
            setStatusType('error');
            return;
        }

        try {
            setGenerateLoading(true);

            const quantityUpdated = await updateQuantity();

            if (!quantityUpdated) return;

            const response = await API.post(
                `/box-label-generation/sessions/${sessionId}/generate`
            );

            setGeneratedLabel(response.data);
            setShowGeneratedModal(true);

            setStatus('Box Label generated successfully');
            setStatusType('complete');

            setSessionId(null);

        } catch (error) {
            setStatus(getErrorMessage(error));
            setStatusType('error');
        } finally {
            setGenerateLoading(false);
        }
    };

    // ------------------------------------
    // NEW SESSION AFTER GENERATION
    // ------------------------------------

    const handleNewSession = async () => {
        const result = await createSession(
            selectedBoxId,
            stuffQuantity
        );

        if (result) {
            setGeneratedLabel(null);
            setShowGeneratedModal(false);
            setBarcode('');
            setSearchText('');
        }
    };

    // ------------------------------------
    // PRINT / SAVE GENERATED BOX LABEL
    // Uses the same 100mm x 50mm layout as the web Box Label screen.
    // ------------------------------------

    const handlePrintLabel = async () => {
        const element = document.getElementById('mbl-box-label-print');

        if (!element) {
            setStatus('Generated box label preview not found');
            setStatusType('error');
            return;
        }

        const printWindow = window.open('', '_blank', 'width=900,height=600');

        if (!printWindow) {
            setStatus('Please allow pop-ups to print or save the label');
            setStatusType('error');
            return;
        }

        printWindow.document.open();
        printWindow.document.write(`
      <!DOCTYPE html>
      <html>
      <head>
        <title>Box Label</title>
        <style>
          @page { size: 100mm 50mm; margin: 0; }
          * { box-sizing: border-box; }
          html, body {
            width: 100mm; height: 50mm; margin: 0; padding: 0;
            font-family: Arial, sans-serif; background: #fff;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          #mbl-box-label-print {
            width: 100mm !important;
            height: 50mm !important;
            max-width: 100mm !important;
            margin: 0 !important;
            padding: 2mm !important;
            border: 1.5px solid #111 !important;
            border-radius: 3mm !important;
            overflow: hidden !important;
            display: flex !important;
            flex-direction: column !important;
            gap: 1mm !important;
            background: #fff !important;
            color: #111 !important;
            box-sizing: border-box !important;
          }
          .mbl-label-heading {
            width: 100%;
            height: 8mm;
            min-height: 8mm;
            flex: 0 0 8mm;
            display: grid;
            grid-template-columns: 25mm 1fr 25mm;
            align-items: center;
            background: #06243b !important;
            color: #fff !important;
            border-radius: 2mm;
            margin: 0 !important;
            padding: 0 2mm;
            box-sizing: border-box;
          }
          .mbl-label-logo {
            width: 23mm; height: 6.5mm; display: flex;
            align-items: center; justify-content: center;
            background: #fff !important; border-radius: 1mm; overflow: hidden;
          }
          .mbl-label-logo img {
            display: block !important; width: 100% !important;
            height: 100% !important; max-width: 23mm !important;
            max-height: 6.5mm !important; object-fit: contain !important;
            padding: .5mm;
          }
          .mbl-label-title {
            text-align: center; font-size: 17pt; font-weight: 800;
            line-height: 1; white-space: nowrap;
          }
          .mbl-label-layout {
            display: grid;
            grid-template-columns: minmax(0, 1fr) 27mm;
            gap: 2mm;
            align-items: stretch;
            flex: 1 1 auto;
            min-height: 0;
            width: 100%;
          }
          .mbl-label-details {
            display: grid;
            grid-template-rows: repeat(5, minmax(0, 1fr));
            width: 100%;
            height: 100%;
            min-height: 0;
            border: 1px solid #222;
            box-sizing: border-box;
          }
          .mbl-label-details > div {
            display: grid;
            grid-template-columns: 45% 55%;
            height: auto;
            min-height: 0;
            border-bottom: 1px solid #222;
            box-sizing: border-box;
          }
          .mbl-label-details > div:last-child { border-bottom: none; }
          .mbl-label-details b {
            display: flex; align-items: center; white-space: nowrap;
            background: #e8e8e8 !important; border-right: 1px solid #222;
            padding: 0 1mm; font-size: 6.5pt; line-height: 1; font-weight: 800;
          }
          .mbl-label-details span {
            display: flex; align-items: center; min-width: 0;
            padding: 0 1mm; font-size: 7.5pt; line-height: 1;
            font-weight: 700; overflow: hidden; overflow-wrap: anywhere;
          }
          .mbl-label-qr {
            display: flex;
            justify-content: center;
            align-items: center;
            width: 27mm;
            height: 100%;
            min-height: 0;
          }
          .mbl-label-qr svg {
            width: 26mm !important; height: 26mm !important; display: block;
          }
        </style>
      </head>
      <body>${element.outerHTML}</body>
      </html>
    `);
        printWindow.document.close();

        try {
            const images = Array.from(printWindow.document.images);
            await Promise.all(images.map((img) => {
                if (img.complete) {
                    return img.decode ? img.decode().catch(() => { }) : Promise.resolve();
                }
                return new Promise((resolve) => {
                    img.onload = resolve;
                    img.onerror = resolve;
                });
            }));
            printWindow.focus();
            setTimeout(() => printWindow.print(), 300);
        } catch (error) {
            printWindow.focus();
            printWindow.print();
        }

        printWindow.onafterprint = () => printWindow.close();
    };

    // ------------------------------------
    // SEARCH SCANNED PARTS
    // ------------------------------------

    const filteredParts = scannedParts.filter((item) => {
        const search = searchText.toLowerCase();

        return (
            String(item.partNumber || '').toLowerCase().includes(search) ||
            String(item.partName || '').toLowerCase().includes(search) ||
            String(item.serialNo || '').toLowerCase().includes(search) ||
            String(item.boxName || '').toLowerCase().includes(search)
        );
    });

    const scannedCount = scannedParts.length;

    const progress = Number(stuffQuantity) > 0
        ? Math.min(
            (scannedCount / Number(stuffQuantity)) * 100,
            100
        )
        : 0;

    const handleLogout = () => {
        navigate(-1);
    };

    // ------------------------------------
    // UI
    // ------------------------------------

    return (
        <div className="mobile-box-label-page">


{/* BOX CHANGE CONFIRMATION MODAL */}


{/* RESPONSIVE BOX CHANGE CONFIRMATION */}

{showBoxChangeModal &&
    createPortal(
        <div
            className="mbl-confirm-overlay"
            onMouseDown={(e) => {
                if (e.target === e.currentTarget && !loading) {
                    cancelBoxChange();
                }
            }}
        >
            <div
                className="mbl-confirm-modal"
                role="dialog"
                aria-modal="true"
                aria-labelledby="box-confirm-title"
            >
                <div className="mbl-confirm-header">
                    <div className="mbl-confirm-icon">
                        <FaBox />
                    </div>

                    <h5 id="box-confirm-title">
                        Change Box Confirmation
                    </h5>
                </div>

                <div className="mbl-confirm-body">

                    <div className="mbl-confirm-warning">
                        <FaExclamationTriangle />
                    </div>

                    <h6>
                        Are you sure you want to change the box?
                    </h6>

                    <p>
                        Changing the box will close the current
                        scanning session and clear the scanned
                        parts. Do you want to continue?
                    </p>

                </div>

                <div className="mbl-confirm-footer">

                    <button
                        type="button"
                        className="mbl-confirm-cancel"
                        onClick={cancelBoxChange}
                        disabled={loading}
                    >
                        Cancel
                    </button>

                    <button
                        type="button"
                        className="mbl-confirm-yes"
                        onClick={confirmBoxChange}
                        disabled={loading}
                    >
                        {loading ? (
                            <>
                                <CSpinner size="sm" />
                                Changing...
                            </>
                        ) : (
                            'Yes, Change Box'
                        )}
                    </button>

                </div>
            </div>
        </div>,
        document.body
    )
}



            {/* HEADER */}

            <div className="mbl-header">

                <div className="mbl-header-top">
                    <span>
                        {new Date().toLocaleDateString('en-GB', {
                            day: '2-digit',
                            month: 'short',
                            year: 'numeric',
                        })}
                        {' '}
                        {new Date().toLocaleTimeString()}
                    </span>

                    <FaSignOutAlt
                        className="mbl-logout"
                        onClick={handleLogout}
                    />
                </div>

                <h3>BOX LABEL GENERATION</h3>

                <p>Scan parts and generate box labels</p>

            </div>

            {loading ? (
                <div className="mbl-loading">
                    <CSpinner color="primary" />
                    <span>Loading Box Details...</span>
                </div>
            ) : (

                <>

                    {/* BOX SELECTION */}

                    <div className="mbl-form-card">

                        <div className="mbl-field">

                            <label>Box Name <span>*</span></label>

                            <select
                                value={selectedBoxId}
                                onChange={handleBoxChange}
                                disabled={!boxes.length || scanLoading}
                            >
                                {boxes.map((box) => (
                                    <option
                                        key={box.boxId ?? box.BoxId}
                                        value={box.boxId ?? box.BoxId}
                                    >
                                        {box.boxName ?? box.BoxName}
                                    </option>
                                ))}
                            </select>

                        </div>

                        {/* PART DETAILS */}

                        <div className="mbl-two-column">

                            <div className="mbl-field">

                                <label>Part Number <span>*</span></label>

                                <input
                                    type="text"
                                    value={partNumber}
                                    readOnly
                                />

                            </div>

                            <div className="mbl-field">

                                <label>Part Name <span>*</span></label>

                                <input
                                    type="text"
                                    value={partName}
                                    readOnly
                                />

                            </div>

                            <div className="mbl-field">

                                <label>UOM</label>

                                <input
                                    type="text"
                                    value={uom}
                                    readOnly
                                />

                            </div>

                            <div className="mbl-field">

                                <label>Stuff Quantity <span>*</span></label>

                                <input
                                    type="number"
                                    min="1"
                                    value={stuffQuantity}
                                    onChange={(e) =>
                                        setStuffQuantity(e.target.value)
                                    }
                                    onBlur={updateQuantity}
                                />

                            </div>

                        </div>

                        {/* BARCODE SCANNER */}

                        <form
                            className="mbl-field mbl-scan-field"
                            onSubmit={(e) => e.preventDefault()}
                        >

                            <label>Scan Part Label / Barcode <span>*</span></label>

                            <div className="mbl-scan-input">


                                <input
                                    ref={barcodeRef}
                                    type="text"
                                    placeholder="Scan part barcode..."
                                    value={barcode}
                                    onFocus={() => initializeScanAudio()}
                                    onPointerDown={() => initializeScanAudio()}
                                    onKeyDown={(e) => {
                                        initializeScanAudio();

                                        if (e.key === 'Enter' || e.key === 'Tab') {
                                            e.preventDefault();
                                            e.stopPropagation();

                                            if (scanTimerRef.current) {
                                                clearTimeout(scanTimerRef.current);
                                                scanTimerRef.current = null;
                                            }

                                            const scannedValue = e.currentTarget.value;

                                            if (scannedValue.trim()) {
                                                handleScan(e, scannedValue);
                                            }
                                        }
                                    }}
                                    onChange={handleBarcodeChange}
                                    disabled={scanLoading || !sessionId}
                                    autoComplete="off"
                                />


                                <button
                                    type="button"
                                    onClick={() => handleScan()}
                                    disabled={scanLoading || !barcode.trim()}
                                >
                                    {scanLoading ? (
                                        <CSpinner size="sm" />
                                    ) : (
                                        <FaBarcode />
                                    )}
                                </button>

                            </div>

                        </form>

                        {/* STATUS */}

                        <div className={`mbl-status ${statusType}`}>

                            {statusType === 'error' ? (
                                <FaTimes />
                            ) : (
                                <FaCheckCircle />
                            )}

                            <span>{status}</span>

                        </div>

                    </div>

                    {/* BOX PROGRESS */}

                    <div className="mbl-progress-card">

                        <div className="mbl-progress-heading">
                            <FaCube />
                            <strong>Box Progress</strong>
                        </div>

                        <div className="mbl-progress-info">

                            <span>Scanned :</span>

                            <strong>
                                {scannedCount} / {stuffQuantity}
                            </strong>

                        </div>

                        <div className="mbl-progress-track">
                            <div
                                className="mbl-progress-fill"
                                style={{ width: `${progress}%` }}
                            />
                        </div>

                        <div className="mbl-progress-percent">
                            {Math.round(progress)}%
                        </div>

                    </div>

                    {/* SCANNED PARTS */}

                    <div className="mbl-scanned-card">

                        <div className="mbl-scanned-heading">

                            <strong>Scanned Parts</strong>

                            <span>
                                {scannedCount} / {stuffQuantity} Scanned
                            </span>

                        </div>

                        {/* SEARCH */}

                        <div className="mbl-search">

                            <FaSearch />

                            <input
                                type="text"
                                placeholder="Search..."
                                value={searchText}
                                onChange={(e) =>
                                    setSearchText(e.target.value)
                                }
                            />

                        </div>

                        {/* TABLE */}

                        <div className="mbl-table-wrapper">

                            <table className="mbl-table">

                                <thead>
                                    <tr>
                                        <th>S.NO</th>
                                        <th>PART NUMBER</th>
                                        <th>PART NAME</th>
                                        <th>BOX NAME</th>
                                        <th>SCAN TIME</th>
                                        <th>ACTION</th>
                                    </tr>
                                </thead>

                                <tbody>

                                    {filteredParts.length > 0 ? (
                                        filteredParts.map((item, index) => (
                                            <tr key={item.scanId}>

                                                <td>{index + 1}</td>

                                                <td>{item.partNumber}</td>

                                                <td>{item.partName}</td>

                                                <td>{item.boxName}</td>

                                                <td>
                                                    {item.scannedOn
                                                        ? new Date(item.scannedOn).toLocaleString()
                                                        : '-'}
                                                </td>

                                                <td>
                                                    <button
                                                        className="mbl-delete-btn"
                                                        onClick={() =>
                                                            handleDeleteScan(item.scanId)
                                                        }
                                                        disabled={!sessionId}
                                                    >
                                                        <FaTrash />
                                                    </button>
                                                </td>

                                            </tr>
                                        ))
                                    ) : (
                                        <tr>
                                            <td colSpan="6" className="mbl-empty">
                                                No scanned parts found
                                            </td>
                                        </tr>
                                    )}

                                </tbody>

                            </table>

                        </div>

                    </div>

                    {/* BOTTOM ACTIONS */}

                    <div className="mbl-bottom-actions">

                        <button
                            className="mbl-clear-btn"
                            onClick={handleClear}
                            disabled={!sessionId || loading}
                        >
                            Clear
                        </button>

                        <button
                            className="mbl-generate-btn"
                            onClick={handleGenerate}
                            disabled={
                                !sessionId ||
                                scannedCount !== Number(stuffQuantity) ||
                                generateLoading
                            }
                        >

                            {generateLoading ? (
                                <CSpinner size="sm" />
                            ) : (
                                <>
                                    <FaPrint /> Generate Box Label
                                </>
                            )}

                        </button>

                    </div>

                </>

            )}

            {/* GENERATED LABEL MODAL - LABEL PREVIEW AND ACTIONS ONLY */}
            {showGeneratedModal && generatedLabel && (
                <div
                    className="mbl-modal-overlay"
                    role="presentation"
                    onMouseDown={(e) => {
                        if (e.target === e.currentTarget) {
                            setShowGeneratedModal(false);
                        }
                    }}
                >
                    <div
                        className="mbl-generated-modal"
                        role="dialog"
                        aria-modal="true"
                        aria-label="Generated box label"
                    >
                        {/* Printable label: 100mm x 50mm */}
                        <div className="mbl-label-preview-wrap">
                            <div className="mbl-label-print" id="mbl-box-label-print">
                                <div className="mbl-label-heading">
                                    <div className="mbl-label-logo">
                                        <img src={CompanyLogo} alt="FORVIA" />
                                    </div>
                                    <span className="mbl-label-title">BOX LABEL</span>
                                    <div className="mbl-label-heading-spacer" />
                                </div>

                                <div className="mbl-label-layout">
                                    <div className="mbl-label-details">
                                        <div><b>LABEL ID</b><span>{generatedLabel.labelCode}</span></div>
                                        <div><b>PART NUMBER</b><span>{generatedLabel.partNumber}</span></div>
                                        <div><b>PART NAME</b><span>{generatedLabel.partName}</span></div>
                                        <div><b>BOX NAME</b><span>{generatedLabel.boxName}</span></div>
                                        <div><b>STUFF QUANTITY</b><span>{generatedLabel.stuffQuantity}</span></div>
                                    </div>
                                    <div className="mbl-label-qr">
                                        <QRCodeSVG
                                            value={generatedLabel.qrPayload || ''}
                                            size={180}
                                            level="M"
                                            includeMargin
                                        />
                                    </div>
                                </div>
                            </div>
                        </div>

                        <div className="mbl-label-actions">
                            <button
                                type="button"
                                className="mbl-label-pdf-btn"
                                onClick={handlePrintLabel}
                            >
                                <FaPrint /> Save as PDF
                            </button>

                            <button
                                type="button"
                                className="mbl-label-print-btn"
                                onClick={handlePrintLabel}
                            >
                                <FaPrint /> Print
                            </button>

                            <button
                                type="button"
                                className="mbl-label-close-btn"
                                onClick={() => setShowGeneratedModal(false)}
                            >
                                <FaTimes /> Cancel
                            </button>
                        </div>
                    </div>
                </div>
            )}

        </div>
    );
};

export default MobileBoxLabelGeneration;
