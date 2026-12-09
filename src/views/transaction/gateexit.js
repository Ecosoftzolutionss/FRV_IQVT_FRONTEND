import React, { useEffect, useRef, useState } from 'react'
import { CCard, CCardBody } from '@coreui/react'
import { FaSignOutAlt } from 'react-icons/fa'
import { toast } from 'react-toastify'
import ScanIcon from '../../assets/images/boxicons_scan-filled.png'
import API from '../../api.js'
import '../../assets/CSS/user.css'

const GateExit = () => {
  const scanRef = useRef(null);
  const pendingAddTimeout = useRef(null);
  const [isScanning, setIsScanning] = useState(false);

  // Mirrors the DOM value for display only (gate-scanned-value-display,
  // the Gate Exit button's disabled state). The <input> itself is
  // intentionally uncontrolled — see the input below — so this state is
  // never fed back into it.
  const [scanValue, setScanValue] = useState('');
  const [scannedData, setScannedData] = useState(null);
  const [showPopup, setShowPopup] = useState(false);
  const [isLoading, setIsLoading] = useState(false);

  // Cancels a scheduled "end of scan" submit. A barcode payload can contain
  // an embedded \r\n that the scanner emits as a literal Enter keystroke
  // mid-scan; that is NOT the end of the scan.
  const cancelPendingAdd = () => {
    if (pendingAddTimeout.current) {
      clearTimeout(pendingAddTimeout.current)
      pendingAddTimeout.current = null
    }
  }

  useEffect(() => {
    focusScanner()
    return () => cancelPendingAdd()
  }, [])

  // Keeps focus locked on the scanner input so keystrokes from the
  // hardware scanner always land there, same as ScanInvoice.
  useEffect(() => {
    const handleGlobalKeydown = (e) => {
      // Block any modifier-combined keystroke outright. Legitimate scan
      // data is just plain characters plus Tab/Enter. Best-effort only:
      // some browser shortcuts (Ctrl+T/N/W) cannot be intercepted by page
      // JavaScript; the real fix is on the scanner side (keyboard layout
      // or USB-CDC/serial mode).
      if (e.ctrlKey || e.metaKey || e.altKey) {
        e.preventDefault()
        e.stopPropagation()
        if (document.activeElement !== scanRef.current) {
          scanRef.current?.focus()
        }
        return
      }

      const active = document.activeElement
      if (active === scanRef.current) return

      // Never let Tab move focus away from the scanner.
      if (e.key === 'Tab') {
        e.preventDefault()
        scanRef.current?.focus()
        return
      }

      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(active?.tagName) && active !== scanRef.current) {
        return
      }

      e.preventDefault()
      scanRef.current?.focus()
    }

    document.addEventListener('keydown', handleGlobalKeydown, true)
    return () => document.removeEventListener('keydown', handleGlobalKeydown, true)
  }, [])

  const focusScanner = () => {
    setTimeout(() => {
      scanRef.current?.focus()
    }, 100)
  }

  // Clears both the uncontrolled DOM input and the mirrored display state.
  const clearScanInput = () => {
    cancelPendingAdd()
    if (scanRef.current) scanRef.current.value = ''
    setScanValue('')
  }

  const handleScanClick = () => {
    focusScanner()
  }

  // ------------------------------------------------------------------
  // Invoice number extraction
  //
  // Barcode layout (fields are fused, no fixed delimiter):
  //   SHOP CODE (2) + PO NUMBER (10) + PART NUMBER (9-11, starts "28")
  //   + INVOICE NUMBER (10 digits) + DATE + AMOUNTS + TARIFF ...
  //
  // Some barcodes/scanner configs leave a stray space between fields, e.g.
  // "AC480192466328700K6150 1072613225...". The old code read the 10
  // characters right after the part number without allowing for that
  // space, then fell through to an "any 8-13 digits" guess that returned a
  // slice of the PO number as the invoice number.
  //
  //   1) Tariff-anchored path (when the tariff survived as its own token).
  //   2) Structure-anchored path on the whitespace-stripped scan:
  //      12-char header + part number ("28...") + 10-digit invoice. Part
  //      length is found by trial (10, 11, 9).
  //   3) No guessing: return null so the user sees an error instead of a
  //      wrong lookup.
  // ------------------------------------------------------------------
  const TARIFF_PATTERN = /^\d{4}\.\d{2}\.\d{3}\.\d{2}$/
  const PART_NUMBER_PREFIX = '28'
  const PART_LENGTHS_TO_TRY = [10, 11, 9]

  const extractInvoiceNo = (rawValue) => {
    const clean = rawValue
      .replace(/\r/g, '')
      .replace(/\$/g, '')
      .replace(/\s+/g, ' ')
      .trim()

    // 1) Tariff-anchored
    const tokens = clean.split(/\s+/).filter(Boolean)
    const tariffIdx = tokens.findIndex((t) => TARIFF_PATTERN.test(t))

    if (tariffIdx >= 3) {
      const invoiceMatch = tokens[tariffIdx - 3].match(/\d{10}$/)
      if (invoiceMatch) return invoiceMatch[0]
    }

    // 2) Structure-anchored, ignoring all whitespace
    const compact = clean.replace(/\s+/g, '')
    for (const partLen of PART_LENGTHS_TO_TRY) {
      const re = new RegExp(
        `[A-Za-z0-9]{2}\\d{10}${PART_NUMBER_PREFIX}[A-Za-z0-9]{${partLen - PART_NUMBER_PREFIX.length}}(\\d{10})`
      )
      const m = compact.match(re)
      if (m) return m[1]
    }

    // 3) Nothing recognizable: do not guess.
    return null
  }

  const handleScanSubmit = async (barcodeValue) => {
    if (!barcodeValue || isScanning) return

    setIsScanning(true)
    setIsLoading(true)

    try {
      const user = JSON.parse(sessionStorage.getItem('user') || '{}')

      // Use the logged-in user's actual USER_MASTER user ID.
      // Do not fall back to a hard-coded user ID because Gate Exit
      // validation depends on matching this ID with the Part Scan user
      // (PartScanSerial.Scanned_By).
      const userId =
        user?.userId ??
        user?.id ??
        user?.UserId ??
        user?.User_ID

      if (!userId || Number(userId) <= 0) {
        toast.error('Logged-in user not found. Please login again.')
        clearScanInput()
        return
      }

      const invoiceNo = extractInvoiceNo(barcodeValue)

      if (!invoiceNo) {
        toast.error('Invoice number not found in scan')
        clearScanInput()
        return
      }

      const res = await API.post('/GateExit/scan', {
        invoiceNo,
        userId: Number(userId),
      })

      setScannedData({
        invoiceNo: res.data.invoiceNo,
        despatchId: res.data.despatchId,
        customerName: res.data.customerName,
        totalQty: res.data.totalQty,
        exitTime: res.data.exitTime,
      })

      setShowPopup(true)
      clearScanInput()
    } catch (err) {
      const responseData = err?.response?.data

      // Backend returns validation errors as { message: '...' }.
      const errorMessage =
        typeof responseData === 'string'
          ? responseData
          : responseData?.message ||
            'Gate Exit Failed'

      // Rejected scans must not show the success popup.
      setShowPopup(false)
      setScannedData(null)

      toast.error(errorMessage)

      // Clear the box so the next scan doesn't get appended to this one.
      clearScanInput()
    } finally {
      setIsScanning(false)
      setIsLoading(false)
      focusScanner()
    }
  }

  const handleScanChange = (e) => {
    setScanValue(e.target.value)
  }

  const handleKeyDown = (e) => {
    // Second layer of the same guard as the global handler.
    if (e.ctrlKey || e.metaKey || e.altKey) {
      // A stray modifier mid-scan means more of the scan is still coming.
      cancelPendingAdd()
      e.preventDefault()
      return
    }

    if (e.key === 'Tab') {
      // Scanners send Tab as a field separator mid-scan. Block focus
      // movement; also cancel any pending Enter-triggered submit since
      // more of the scan is coming.
      cancelPendingAdd()
      e.preventDefault()
      return
    }

    if (e.key === 'Enter') {
      // A scanner's final Enter and an embedded \r\n inside the payload
      // look identical when this fires. Schedule the submit and only let
      // it run if no further characters arrive shortly after.
      e.preventDefault()
      cancelPendingAdd()
      pendingAddTimeout.current = setTimeout(() => {
        pendingAddTimeout.current = null
        handleAddClick()
      }, 150) // tune 100-250ms against real scan timing if needed
      return
    }

    // Any ordinary key means the scan is still in progress.
    cancelPendingAdd()
  }

  const handleAddClick = () => {
    // Cancel any timer scheduled by Enter: this can be called directly
    // (button click) while one is still pending.
    cancelPendingAdd()

    // Read straight from the DOM (source of truth for the uncontrolled
    // input) rather than the mirrored state.
    const value = (scanRef.current?.value || '').trim()

    if (!value) {
      toast.warning('Please scan invoice')
      focusScanner()
      return
    }

    handleScanSubmit(value)
  }

  const closePopup = () => {
    setShowPopup(false)
    setScannedData(null)
    focusScanner()
  }

  return (
    <div className="user-master-page scan-invoice-page">
      <CCard className="user-form-card scan-card">
        <CCardBody>
          <div className="section-title">GATE EXIT</div>
          <p className="gate-subtitle">
            Scan and verify Invoice
          </p>

          <input
            ref={scanRef}
            type="text"
            // Uncontrolled on purpose: a controlled input forces the DOM
            // value back to React state on every render, which can drop
            // scanner keystrokes mid-scan and corrupt the invoice number.
            onChange={handleScanChange}
            onKeyDown={handleKeyDown}
            onBlur={() => setTimeout(focusScanner, 10)}
            autoComplete="off"
            disabled={isScanning}
            style={{
              position: 'absolute',
              opacity: 0,
              width: 0,
              height: 0,
              border: 'none',
              outline: 'none',
            }}
          />

          <div
            className={`gate-scan-box ${isLoading ? 'gate-exit-scanning' : ''}`}
            onClick={() => {
              if (!isLoading) handleScanClick()
            }}
          >
            {scanValue ? (
              <div className="gate-scanned-value-display">
                {scanValue}
              </div>
            ) : (
              <>
                <img
                  src={ScanIcon}
                  alt="Scan"
                  className="gate-scan-image"
                />

                <span className="scanner-cursor"></span>
                <div className="gate-scan-text">
                  Scan and verify Invoice
                </div>
              </>
            )}
          </div>

          <div className="gate-add-row">
            <button
              type="button"
              className={`gate-add-btn ${isLoading ? 'gate-exit-loading-btn' : ''}`}
              disabled={!scanValue.trim() || isScanning}
              onClick={handleAddClick}
            >
              {isLoading ? (
                <>
                  <span className="gate-exit-spinner" aria-hidden="true"></span>
                  <span style={{ marginLeft: '8px' }}>
                    Processing...
                  </span>
                </>
              ) : (
                <>
                  <FaSignOutAlt />
                  <span style={{ marginLeft: '6px' }}>
                    Gate Exit
                  </span>
                </>
              )}
            </button>
          </div>

          {isLoading ? (
            <div
              className="gate-info-box gate-exit-processing-box"
              role="status"
              aria-live="polite"
            >
              <span
                className="gate-exit-spinner gate-exit-spinner-blue"
                aria-hidden="true"
              ></span>

              <div className="gate-exit-processing-content">
                <strong>Processing Gate Exit...</strong>
                <span>
                  Validating invoice and user. Please wait...
                </span>

                <div
                  className="gate-exit-progress-track"
                  aria-hidden="true"
                >
                  <div className="gate-exit-progress-bar"></div>
                </div>
              </div>
            </div>
          ) : (
            <div className="gate-info-box">
              Scan the Invoice for the Gate Exit
            </div>
          )}

        </CCardBody>
      </CCard>

      {/* Popup */}
      {showPopup && scannedData && (
        <div className="popup-overlay">
          <div className="popup-box">

            <h3 className="popup-title">
              Gate Exit Successful
            </h3>

            <div className="popup-details">

              <div>
                Invoice No :
                <strong>{scannedData.invoiceNo}</strong>
              </div>

              <div>
                Despatch ID :
                <strong>{scannedData.despatchId}</strong>
              </div>

              <div>
                Customer Name :
                <strong>{scannedData.customerName}</strong>
              </div>

              <div>
                Total Quantity :
                <strong>{scannedData.totalQty}</strong>
              </div>

              <div>
                Exit Time :
                <strong>{scannedData.exitTime}</strong>
              </div>

            </div>

            <button
              className="popup-ok-btn"
              onClick={closePopup}
            >
              OK
            </button>

          </div>
        </div>
      )}
    </div>
  )
}

export default GateExit
