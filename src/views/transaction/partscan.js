
// PartScan.jsx
import React, { useCallback, useEffect, useRef, useState } from 'react'
import DataTable from 'react-data-table-component'
import {
  CButton,
  CCard,
  CCardBody,
  CCol,
  CRow,
  CModal,
  CModalBody,
} from '@coreui/react'
import { QRCodeSVG } from 'qrcode.react'
import { toast } from 'react-toastify'
import API from '../../api.js'
import ScanIcon from '../../assets/images/boxicons_scan-filled.png'
import '../../assets/CSS/user.css'

const PartScan = () => {
  const scanRef = useRef(null);
  const timerRef = useRef(null);
  const displayTimerRef = useRef(null);
  const scanLockRef = useRef(false);
  const [header, setHeader] = useState(null);
  const [parts, setParts] = useState([]);
  const [scannedRows, setScannedRows] = useState([]);
  const [isScanning, setIsScanning] = useState(false);
  const [showVerifiedModal, setShowVerifiedModal] = useState(false);
  const [verifiedInvoice, setVerifiedInvoice] = useState('');
  const [verifiedParts, setVerifiedParts] = useState([])
  const [scanDisplayValue, setScanDisplayValue] = useState('');

  const getUserId = () => {
    const user = JSON.parse(sessionStorage.getItem('user') || '{}')
    return user?.userId || user?.id || user?.UserId || user?.User_ID || 1
  }

  const focusScanner = () => {
    if (scanRef.current && !scanRef.current.disabled) {
      scanRef.current.focus()
    }
  }

  useEffect(() => {
    const timer = setInterval(focusScanner, 300)
    return () => clearInterval(timer)
  }, [])

  // Blocks any modifier-combined keystroke outright, everywhere — same
  // protection as ScanInvoice/GateExit. Legitimate scan data is just
  // plain characters plus Tab/Enter; a scanner should never need
  // Ctrl/Alt/Meta held down. If one shows up, it's a misfire (e.g. a
  // keyboard-layout mismatch translating a raw barcode control byte into
  // a browser shortcut) and the safest thing to do is swallow it before
  // the browser can act on it (Bookmark all tabs, Downloads, New Tab,
  // etc.). Also keeps focus locked on the scanner input the same way the
  // other scan screens do, as a stronger complement to the interval-based
  // refocus above (that interval only catches focus loss up to 300ms
  // late; this catches it on the very keystroke that would cause it).
  //
  // Caveat: this is best-effort, not a guarantee. Some browsers treat
  // certain combinations (Ctrl+T, Ctrl+N, Ctrl+W) as reserved at the
  // browser-chrome level and act on them before — or regardless of —
  // dispatching the event to the page at all, so no page-level
  // JavaScript can intercept those. The real fix for this class of bug
  // is on the scanner side (correct USB keyboard country/layout, or
  // switch it to USB-CDC/serial mode so it stops emulating a keyboard
  // entirely).
  useEffect(() => {
    const handleGlobalKeydown = (e) => {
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

      // Never let Tab move focus away from the scanner — scanners send
      // Tab as a field separator, and losing focus mid-scan drops/
      // corrupts whatever character arrives next.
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

  const loadCurrentInvoice = useCallback(async () => {
    try {
      const userId = getUserId()
      const res = await API.get(`/partscan/pending/${userId}`)

      setHeader(res.data)
      setParts(res.data.parts || res.data.Parts || [])
    } catch {
      setHeader(null)
      setParts([])
      setScannedRows([])
    } finally {
      setTimeout(focusScanner, 100)
    }
  }, [])

  useEffect(() => {
    loadCurrentInvoice()
  }, [loadCurrentInvoice])

  const getStatus = (item) => {
    const invQty = Number(item.invoiceQty || item.InvoiceQty || 0)
    const boxCount = Number(item.boxCount || item.BoxCount || 0)
    const partCount = Number(item.partCount || item.PartCount || 0)

    const isBox = item.isBoxTag || item.IsBoxTag
    const isPart = item.isPart || item.IsPart

    const boxDone = !isBox || boxCount >= invQty
    const partDone = !isPart || partCount >= invQty

    if (boxDone && partDone) return 'Verified'
    if (boxCount > 0 || partCount > 0) return 'In Progress'
    return 'Pending'
  }

  const showBoxColumn = parts.some((item) => item.isBoxTag || item.IsBoxTag)
  const showPartColumn = parts.some((item) => item.isPart || item.IsPart)

  const totalQty = parts.reduce(
    (sum, item) => sum + Number(item.invoiceQty || item.InvoiceQty || 0),
    0,
  )

  const totalBoxScanned = parts.reduce((sum, item) => {
    const isBox = item.isBoxTag || item.IsBoxTag
    if (!isBox) return sum
    return sum + Number(item.boxCount || item.BoxCount || 0)
  }, 0)

  const totalPartScanned = parts.reduce((sum, item) => {
    const isPart = item.isPart || item.IsPart
    if (!isPart) return sum
    return sum + Number(item.partCount || item.PartCount || 0)
  }, 0)

  const progressText =
    showBoxColumn && showPartColumn
      ? `Qty ${totalQty} / Box ${totalBoxScanned} / Part ${totalPartScanned}`
      : showBoxColumn
        ? `Qty ${totalQty} / Box ${totalBoxScanned}`
        : showPartColumn
          ? `Qty ${totalQty} / Part ${totalPartScanned}`
          : `Qty ${totalQty}`

  const isAllScanned =
    parts.length > 0 && parts.every((item) => getStatus(item) === 'Verified')

  const handleScanSubmit = async (barcodeValue) => {
    if (!header) {
      toast.error('No invoice loaded. Please scan invoice details first.')
      focusScanner()
      return
    }

    if (!barcodeValue || scanLockRef.current) return

    scanLockRef.current = true
    setIsScanning(true)

    try {
      const userId = getUserId()

      const res = await API.post('/partscan/scan', {
        userId,
        barcode: barcodeValue.trim(),
      })

      const data = res.data

      setParts((prev) =>
        prev.map((item) => {
          const partNo = item.partNo || item.PartNo

          if (partNo === data.partNo) {
            return {
              ...item,
              labelCount:
                data.labelQty !== undefined
                  ? data.labelQty
                  : data.scannedQty || 0,
              LabelCount:
                data.labelQty !== undefined
                  ? data.labelQty
                  : data.scannedQty || 0,
              boxCount:
                data.boxQty !== undefined
                  ? data.boxQty
                  : item.boxCount || 0,
              BoxCount:
                data.boxQty !== undefined
                  ? data.boxQty
                  : item.BoxCount || 0,
              partCount:
                data.partQty !== undefined
                  ? data.partQty
                  : item.partCount || 0,
              PartCount:
                data.partQty !== undefined
                  ? data.partQty
                  : item.PartCount || 0,
            }
          }

          return item
        }),
      )

      setHeader((prev) => ({
        ...prev,
        id: data.headerId,
        Id: data.headerId,
        status: data.headerStatus,
        Status: data.headerStatus,
      }))
      setScannedRows((prev) => [
        ...prev,
        {
          no: prev.length + 1,
          scannedData: data.serialNo || barcodeValue,
          partNo: data.partNo,
          type: data.scanType || data.type || 'PART SCAN',
        },
      ])

      toast.success(data.message || 'Scanned Successfully')
    } catch (err) {
      toast.error(
        err?.response?.data?.message ||
        err?.response?.data ||
        'Scan Failed',
      )
    } finally {
      scanLockRef.current = false
      setIsScanning(false)

      if (timerRef.current) {
        clearTimeout(timerRef.current)
      }
      if (displayTimerRef.current) {
        clearTimeout(displayTimerRef.current)
      }

      if (scanRef.current) {
        scanRef.current.value = ''
      }
      setScanDisplayValue('')

      setTimeout(focusScanner, 20)
    }
  }

  const handleKeyDown = (e) => {
    // Block any modifier-combined keystroke — a scanner should never need
    // Ctrl/Alt/Meta held down, so seeing one is itself a misfire signal.
    if (e.ctrlKey || e.metaKey || e.altKey) {
      e.preventDefault()
      return
    }

    if (e.key === 'Tab') {
      // Scanners send Tab as a field separator mid-scan, not a signal
      // that the scan is complete. Submitting here (the previous
      // behavior) would cut a multi-character scan off early; just stop
      // it from stealing focus and let the rest of the scan continue
      // typing.
      e.preventDefault()
      return
    }

    if (e.key === 'Enter') {
      e.preventDefault()
      if (timerRef.current) {
        clearTimeout(timerRef.current)
      }
      const value = e.target.value.trim()
      if (value) {
        e.target.value = ''
        handleScanSubmit(value)
      }
    }
    // Display updates are handled entirely in handleScanChange (which
    // also fires for these same keystrokes) — scheduling a second,
    // separate update here was redundant and doubled the re-render
    // pressure on every character during a fast scan.
  }
  const handleScanChange = (e) => {
    const input = e.target

    // Update the visible "what did I just scan" display on a short,
    // separate debounce rather than on every single keystroke. Updating
    // React state on every character forces a full re-render of this
    // component — including the DataTable-based tables below, which are
    // comparatively expensive to re-render. During a fast burst of
    // scanner keystrokes, that render work can compete with the JS main
    // thread long enough to delay processing of LATER characters in the
    // same scan. If that delay ever exceeds the submission debounce
    // below, the submission timer (set after an earlier character) can
    // fire before the rest of the barcode has actually landed in the
    // input, submitting a truncated value that the backend correctly
    // rejects as not matching a valid part number. Decoupling the two
    // keeps the hot keystroke path light.
    if (displayTimerRef.current) clearTimeout(displayTimerRef.current)
    displayTimerRef.current = setTimeout(() => {
      setScanDisplayValue(input.value)
    }, 80)

    if (timerRef.current) {
      clearTimeout(timerRef.current)
    }

    // Generous safety-net window: Enter (handled immediately in
    // handleKeyDown, with no debounce at all) is the primary end-of-scan
    // signal and covers any scanner configured to send a CR/LF suffix,
    // which is the normal case. This timer only exists to catch a
    // scanner that doesn't send one. Widening it gives real
    // inter-character gaps — including any caused by the render
    // contention described above — much more headroom before being
    // mistaken for "scan finished", at the cost of a slightly longer
    // wait for that fallback path specifically.
    timerRef.current = setTimeout(() => {
      const value = input.value.trim()

      if (!value) return

      input.value = ''
      handleScanSubmit(value)
    }, 700)
  }

  const handleConfirm = async () => {
    const headerId = header?.id || header?.Id
    const invoiceNumber =
      header?.invoiceNumber ||
      header?.InvoiceNumber ||
      ''

    if (!headerId) {
      toast.error('Header not found')
      focusScanner()
      return
    }

    try {
      const userId = getUserId()

      // IMPORTANT:
      // Save the current verified parts BEFORE loading next invoice
      const partsForPrint = parts.map((item) => ({
        partNumber:
          item.partNo ||
          item.PartNo ||
          '',
        quantity: Number(
          item.invoiceQty ||
          item.InvoiceQty ||
          0
        ),
      }))

      await API.post(
        `/partscan/confirm/${headerId}?userId=${userId}`
      )

      setVerifiedInvoice(invoiceNumber)
      setVerifiedParts(partsForPrint)

      setShowVerifiedModal(true)

      toast.success('Confirmed Successfully')

      setScannedRows([])

      // Load next invoice after preserving print data
      await loadCurrentInvoice()

    } catch (err) {
      toast.error(
        err?.response?.data?.message ||
        err?.response?.data ||
        'Confirm Failed'
      )

      focusScanner()
    }
  }
  const handlePrintVerified = () => {
    const printWindow = window.open(
      '',
      '_blank',
      'width=500,height=400'
    )

    if (!printWindow) {
      toast.error('Please allow popups to print the label')
      return
    }

    // Use the QR generated in the verification modal.
    const qrSvg = document.querySelector(
      '#verified-print-label .verified-qr svg'
    )

    if (!qrSvg) {
      toast.error('QR code not found')
      printWindow.close()
      return
    }

    const qrSvgHtml = qrSvg.outerHTML

    printWindow.document.open()

    printWindow.document.write(`
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="UTF-8" />
      <title>Verified Label</title>

      <style>
        @page {
          size: 100mm 65mm;
          margin: 0;
        }

        * {
          box-sizing: border-box;
        }

        html,
        body {
          width: 100mm;
          height: 65mm;
          margin: 0;
          padding: 0;
          background: #fff;
        }

        body {
          font-family: Arial, sans-serif;
          overflow: hidden;
        }

        .print-label {
          width: 100mm;
          height: 65mm;
          padding: 3mm 4mm;
          background: #fff;
          border: 0.3mm solid #000;
          display: flex;
          flex-direction: column;
          align-items: center;
          overflow: hidden;
        }

        .verified {
          flex: 0 0 auto;
          color: #16a34a;
          font-size: 4.5mm;
          font-weight: 800;
          line-height: 1;
          margin: 0;
          padding: 0;
          text-align: center;
          white-space: nowrap;
        }

        .invoice {
          flex: 0 0 auto;
          color: #111;
          font-size: 2mm;
          font-weight: 600;
          line-height: 1;
          margin-top: 1mm;
          margin-bottom: 2mm;
        }

        .parts-table {
          flex: 0 0 auto;
          width: 92mm;
          border-top: 0.3mm solid #000;
        }

        .part-row {
          width: 100%;
          min-height: 8mm;
          display: grid;
          grid-template-columns: 1fr 18mm;
          border-bottom: 0.3mm solid #000;
          padding: 1mm 0;
        }

        .part-info {
          display: flex;
          flex-direction: column;
          text-align: left;
          justify-content: center;
          min-width: 0;
        }

        .part-label,
        .qty-label {
          font-size: 1.5mm;
          color: #333;
          line-height: 1;
        }

        .part-number,
        .quantity {
          font-size: 2.5mm;
          font-weight: 700;
          color: #000;
          line-height: 1.2;
          margin-top: 0.8mm;
        }

        .qty-info {
          display: flex;
          flex-direction: column;
          align-items: flex-end;
          justify-content: center;
          text-align: right;
        }

        /* QR uses all remaining label space, up to 28mm. */
        .qr-container {
          flex: 1 1 auto;
          min-height: 0;
          width: 100%;
          margin-top: 2mm;
          display: flex;
          align-items: center;
          justify-content: center;
          overflow: hidden;
        }

        .qr-container svg {
          width: min(28mm, 100%) !important;
          height: min(28mm, 100%) !important;
          max-width: 100% !important;
          max-height: 100% !important;
          display: block;
          flex: 0 0 auto;
        }
      </style>
    </head>

    <body>
      <div class="print-label">

        <div class="verified">
          Verified with Physical Scanned Lot
        </div>

        <div class="invoice">
          Invoice No : ${verifiedInvoice}
        </div>

        <div class="parts-table">
          ${verifiedParts
        .map(
          (item) => `
                <div class="part-row">
                  <div class="part-info">
                    <div class="part-label">Part Number</div>
                    <div class="part-number">${item.partNumber}</div>
                  </div>

                  <div class="qty-info">
                    <div class="qty-label">Quantity</div>
                    <div class="quantity">${item.quantity}</div>
                  </div>
                </div>
              `
        )
        .join('')}
        </div>

        <div class="qr-container">
          ${qrSvgHtml}
        </div>

      </div>
    </body>
    </html>
  `)

    printWindow.document.close()
    printWindow.focus()

    setTimeout(() => {
      printWindow.print()

      setTimeout(() => {
        printWindow.close()
      }, 500)
    }, 500)
  }
  const partColumns = [
    {
      name: 'S.No',
      cell: (row, index) => index + 1,
      width: '70px',
      center: true,
    },
    {
      name: 'Part No',
      selector: (row) => row.partNo || row.PartNo,
      grow: 1,
      wrap: true,
      center: true,
    },
    {
      name: 'Invoice Qty',
      selector: (row) => row.invoiceQty || row.InvoiceQty,
      width: '120px',
      center: true,
    },
    ...(showBoxColumn
      ? [
        {
          name: 'Box Scanned',
          cell: (row) => {
            const isBox = row.isBoxTag || row.IsBoxTag
            if (!isBox) return <span className="text-muted">-</span>

            return (
              <span style={{ color: '#2563eb', fontWeight: '700' }}>
                {row.boxCount || row.BoxCount || 0}
              </span>
            )
          },
          width: '150px',
          center: true,
        },
      ]
      : []),
    ...(showPartColumn
      ? [
        {
          name: 'Part Scanned',
          cell: (row) => {
            const isPart = row.isPart || row.IsPart
            if (!isPart) return <span className="text-muted">-</span>

            return (
              <span style={{ color: '#f59e0b', fontWeight: '700' }}>
                {row.partCount || row.PartCount || 0}
              </span>
            )
          },
          width: '150px',
          center: true,
        },
      ]
      : []),
    {
      name: 'Status',
      cell: (row) => {
        const status = getStatus(row)

        return (
          <span
            style={{
              background:
                status === 'Verified'
                  ? '#dcfce7'
                  : status === 'In Progress'
                    ? '#fef3c7'
                    : '#f3f4f6',
              color:
                status === 'Verified'
                  ? '#15803d'
                  : status === 'In Progress'
                    ? '#b45309'
                    : '#6b7280',
              padding: '4px 12px',
              borderRadius: '20px',
              fontWeight: '700',
            }}
          >
            {status}
          </span>
        )
      },
      width: '150px',
      center: true,
    },
  ]

  const scanColumns = [
    {
      name: 'S.No',
      selector: (row) => row.no,
      width: '65px',
      center: true,
    },
    {
      name: 'Scanned Data',
      selector: (row) => row.scannedData,
      grow: 1,
      wrap: true,
      center: true,
    },
    {
      name: 'Type',
      selector: (row) => row.type,
      width: '115px',
      wrap: true,
      center: true,
    },
  ]

  return (
    <div className="part-scan-page">
      <CRow className="part-scan-layout g-3">
        <CCol xs={12} lg={3} className="part-left-col">
          <CCard className="part-summary-card">
            <CCardBody className="text-center">
              <div className="invoice-no">
                {header?.invoiceNumber ||
                  header?.InvoiceNumber ||
                  'No Invoice Scanned'}
              </div>

              <div className="customer-name">
                {header?.customerName ||
                  header?.CustomerName ||
                  'Please scan an invoice to continue'}
              </div>

              <div className="customer-no">
                Customer No.{' '}
                <span>{header?.customerId || header?.CustomerId || 'N/A'}</span>
              </div>

              <div className="customer-no mt-2">
                Status:{' '}
                <span>{header?.status || header?.Status || 'Awaiting Invoice Scan'}</span>
              </div>
            </CCardBody>
          </CCard>

          <CCard className="mt-3 progress-card">
            <CCardBody>
              <div className="progress-header">
                <strong>Scan Progress</strong>
                <span className="progress-pill">{progressText}</span>
              </div>

              <div className="scan-progress-grid">
                <DataTable
                  columns={scanColumns}
                  data={scannedRows}
                  noHeader
                  dense
                  persistTableHead
                  fixedHeader
                  fixedHeaderScrollHeight="500px"
                  noDataComponent=""
                />
              </div>
            </CCardBody>
          </CCard>
        </CCol>

        <CCol xs={12} lg={9} className="part-right-col">
          <CCard className="scan-part-card">
            <CCardBody>
              <div className="section-title">SCAN PART</div>

              <label className="custom-label">
                Scan Part Label / Barcode <span className="required">*</span>
              </label>

              <div className="part-scan-box" onClick={focusScanner}>
                <img src={ScanIcon} alt="scan" className="part-scan-img" />

                <input
                  ref={scanRef}
                  type="text"
                  onChange={handleScanChange}
                  onKeyDown={handleKeyDown}
                  onBlur={() => setTimeout(focusScanner, 10)}
                  className="scanner-input"
                  autoComplete="off"
                  autoFocus
                  disabled={isScanning}
                />

                <span className="part-scanner-cursor"></span>

                <div>{isScanning ? 'Processing...' : 'Scan Part Barcode'}</div>

                {scanDisplayValue && (
                  <div className="scanned-value-display">{scanDisplayValue}</div>
                )}
              </div>
            </CCardBody>
          </CCard>

          <CCard className="mt-3 scanned-card">
            <CCardBody>
              <div className="table-header mb-4">
                <div className="table-title">
                  <span>SCANNED PARTS (CURRENT INVOICE)</span>
                </div>

                <span className="progress-pill">{progressText}</span>
              </div>

              <div className="parts-table-wrapper">
                <DataTable
                  columns={partColumns}
                  data={parts}
                  noHeader={false}
                  responsive
                  pagination
                  persistTableHead
                  highlightOnHover={false}
                  noDataComponent="No Invoice Scanned"
                />
              </div>

              {isAllScanned && (
                <div className="confirm-area">
                  <CButton className="confirm-btn" onClick={handleConfirm}>
                    Confirm
                  </CButton>
                </div>
              )}
            </CCardBody>
          </CCard>
        </CCol>
      </CRow>

      <CModal
        visible={showVerifiedModal}
        onClose={() => setShowVerifiedModal(false)}
        alignment="center"
        backdrop="static"
        className="partscan-verified-modal"
      >
        <CModalBody className="text-center verified-modal-body">

          <div
            id="verified-print-label"
            className="verified-label-preview"
          >

            {/* CHECK */}
            <div className="verified-symbol">
              ✓
            </div>

            {/* VERIFIED */}
            <div className="verified-text">
              VERIFIED WITH
              <br />
              PHYSICAL SCANNED LOT
            </div>

          {/* INVOICE NUMBER */}
          <div className="verified-invoice-no">
            Invoice No : {verifiedInvoice || '-'}
          </div>

          {/* PART DETAILS */}
          <div className="verified-parts-modal">
            <div className="verified-parts-header">
              <span>Part Number</span>
              <span>Qty</span>
            </div>

            {verifiedParts.length > 0 ? (
              verifiedParts.map((item, index) => (
                <div className="verified-part-modal-row" key={index}>
                  <span className="verified-part-modal-number">
                    {item.partNumber || '-'}
                  </span>

                  <span className="verified-part-modal-qty">
                    {Number(item.quantity) || 0}
                  </span>
                </div>
              ))
            ) : (
              <div className="verified-part-modal-row">
                <span className="verified-part-modal-number">-</span>
                <span className="verified-part-modal-qty">0</span>
              </div>
            )}
          </div>

          {/* QR CODE */}
<div className="verified-qr">
    <QRCodeSVG
        value={JSON.stringify({
            invoice: verifiedInvoice,
            parts: verifiedParts
        })}
        size={150}
        level="H"
        includeMargin
    />
</div>

          </div>

          {/* BUTTONS */}
          <div className="verified-buttons">

            <CButton
              color="success"
              onClick={handlePrintVerified}
            >
              Print Label
            </CButton>

            <CButton
              color="secondary"
              onClick={() => setShowVerifiedModal(false)}
            >
              Close
            </CButton>
          </div>
        </CModalBody>
      </CModal>
    </div>
  )
}

export default PartScan
