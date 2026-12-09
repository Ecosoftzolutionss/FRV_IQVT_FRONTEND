import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Select from 'react-select'
import DataTable from 'react-data-table-component'
import {
  CButton,
  CCard,
  CCardBody,
  CFormInput,
  CModal,
  CModalBody,
  CModalFooter,
  CModalHeader,
  CModalTitle,
} from '@coreui/react'
import { FaPrint, FaTrash, FaQrcode, FaEraser } from 'react-icons/fa'
import { QRCodeSVG } from 'qrcode.react'
import { toast } from 'react-toastify'
import API from '../../api.js'
import usePrivilege from '../hooks/usePrivilege.js'
import '../../assets/CSS/boxlabelgeneration.css'
import CompanyLogo from '../../assets/images/labelimage.png'
import { FaDownload, FaTimes } from 'react-icons/fa'
import {
    initializeScanAudio,
    playSuccessSound,
    playErrorSound,
    playWarningSound
} from '../../utils/scanSound';


const selectStyles = {
  control: (base, state) => ({
    ...base,
    width: '100%',
    minHeight: 38,
    height: 38,
    borderRadius: 4,
    borderColor: state.isFocused ? '#0d6efd' : '#bfcfea',
    boxShadow: state.isFocused
      ? '0 0 0 3px rgba(13, 110, 253, 0.16)'
      : 'none',
    '&:hover': {
      borderColor: '#0d6efd',
    },
    fontSize: 12,
  }),
  valueContainer: (base) => ({
    ...base,
    padding: '2px 12px',
  }),
  indicatorsContainer: (base) => ({
    ...base,
    height: 36,
  }),
  menuPortal: (base) => ({
    ...base,
    zIndex: 9999,
  }),
  menu: (base) => ({
    ...base,
    zIndex: 9999,
    fontSize: 12,
  }),
  placeholder: (base) => ({
    ...base,
    color: '#8493aa',
    fontSize: 12,
  }),
  singleValue: (base) => ({
    ...base,
    color: '#30394b',
    fontSize: 12,
  }),
}


const getErrorMessage = (error, fallback) => {
  const data = error?.response?.data
  if (typeof data === 'string') return data
  if (data?.message) return data.message
  if (data?.title) return data.title
  return fallback
}

const BoxLabelGeneration = () => {
  const [boxes, setBoxes] = useState([])
  const [selectedBox, setSelectedBox] = useState(null)
  const [sessionId, setSessionId] = useState(null)
  const [scans, setScans] = useState([])
  const [barcode, setBarcode] = useState('')
  const [stuffQuantity, setStuffQuantity] = useState('')
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(false)
  const [scanLoading, setScanLoading] = useState(false)
  const [showLabel, setShowLabel] = useState(false)
  const [generatedLabel, setGeneratedLabel] = useState(null)
  const [deleteScan, setDeleteScan] = useState(null)
  const [showDeleteModal, setShowDeleteModal] = useState(false)
  const barcodeRef = useRef(null)
  const scanTimerRef = useRef(null);
const scanInProgressRef = useRef(false);

  const { privileges: userPrivileges = [] } = usePrivilege()
  const privilege = userPrivileges.find((p) => p.menuName === 'Box Label Generation') || {}
  const canView = privilege.canView !== false
  const canGenerate = privilege.canAdd !== false
  const canDelete = privilege.canDelete !== false

  const scannedCount = scans.length
  const requiredCount = Number(stuffQuantity || 0)

  const progress = requiredCount > 0
    ? Math.min(100, Math.round((scannedCount / requiredCount) * 100))
    : 0

  const isComplete = requiredCount > 0 && scannedCount === requiredCount

  const loadBoxes = useCallback(async () => {
    try {
      const response = await API.get('/box-label-generation/boxes')
      setBoxes(Array.isArray(response.data) ? response.data : [])
    } catch (error) {
      toast.error(getErrorMessage(error, 'Failed to load Box Master records'))
    }
  }, [])


  useEffect(() => {
    return () => {
        if (scanTimerRef.current) {
            clearTimeout(scanTimerRef.current);
            scanTimerRef.current = null;
        }
    };
}, []);

  useEffect(() => {
    loadBoxes()
  }, [loadBoxes])

  const updateSessionQuantity = useCallback(async (quantityValue = stuffQuantity) => {
    if (!sessionId) return true

    const quantity = Number(quantityValue)

    if (!Number.isInteger(quantity) || quantity <= 0) {
      toast.error('Stuff Quantity must be a positive whole number')
      return false
    }

    if (quantity < scans.length) {
      toast.error(`Stuff Quantity cannot be less than scanned count (${scans.length})`)
      return false
    }

    try {
      await API.put(`/box-label-generation/sessions/${sessionId}/quantity`, {
        stuffQuantity: quantity,
      })
      return true
    } catch (error) {
      toast.error(getErrorMessage(error, 'Unable to update Stuff Quantity'))
      return false
    }
  }, [sessionId, stuffQuantity, scans.length])

  const startSession = async (option) => {
    const previousSessionId = sessionId

    if (previousSessionId) {
      try {
        await API.delete(`/box-label-generation/sessions/${previousSessionId}`)
      } catch (_) {
        // The previous session may already have been closed.
      }
    }

    setSelectedBox(option || null)
    setScans([])
    setBarcode('')
    setStuffQuantity('')
    setSessionId(null)
    setGeneratedLabel(null)
    setShowLabel(false)

    if (!option) return

    const initialQuantity = Number(option.stuffQuantity || 0)

    if (!Number.isInteger(initialQuantity) || initialQuantity <= 0) {
      toast.error('The selected Box Master record has an invalid Stuff Quantity')
      setSelectedBox(null)
      return
    }

    try {
      setLoading(true)

      const response = await API.post('/box-label-generation/sessions', {
        boxId: option.boxId,
        stuffQuantity: initialQuantity,
      })

      setSessionId(response.data.sessionId)

      setStuffQuantity(
        String(
          response.data.stuffQuantity ||
          response.data.box?.stuffQuantity ||
          initialQuantity
        )
      )

      setSelectedBox({ ...option, ...(response.data.box || {}) })

      setTimeout(() => barcodeRef.current?.focus(), 100)
    } catch (error) {
      setSelectedBox(null)
      setStuffQuantity('')
      toast.error(getErrorMessage(error, 'Unable to start box scanning session'))
    } finally {
      setLoading(false)
    }
  }

  const handleQuantityChange = (event) => {
    const value = event.target.value

    if (value === '' || /^\d+$/.test(value)) {
      setStuffQuantity(value)
    }
  }

 
const handleScan = async (rawValue = barcode) => {

    const rawBarcode = String(rawValue || '').trim();

    if (!rawBarcode || !sessionId || scanInProgressRef.current) {
        return;
    }

    if (scanTimerRef.current) {
        clearTimeout(scanTimerRef.current);
        scanTimerRef.current = null;
    }

    const quantity = Number(stuffQuantity);

    if (!Number.isInteger(quantity) || quantity <= 0) {
        toast.error('Enter a valid Stuff Quantity');
        playErrorSound();
        return;
    }

    if (scans.length >= quantity) {
        toast.error('Required Stuff Quantity completed');
        playWarningSound();
        setBarcode('');
        return;
    }

    scanInProgressRef.current = true;
    setScanLoading(true);

    try {

        const quantitySaved = await updateSessionQuantity(quantity);

        if (!quantitySaved) {
            playErrorSound();
            return;
        }

        const response = await API.post(
            '/box-label-generation/scan',
            {
                sessionId,
                barcode: rawBarcode
            }
        );

        setScans(
            Array.isArray(response.data?.scans)
                ? response.data.scans
                : []
        );

        setBarcode('');

        toast.success(
            response.data?.message || 'Part scanned successfully'
        );

        // Correct scan sound
        playSuccessSound();

    } catch (error) {

        const errorMessage = getErrorMessage(
            error,
            'Barcode scan failed'
        );

        if (/duplicate|already/i.test(errorMessage)) {
            playWarningSound();
        } else {
            playErrorSound();
        }

        toast.error(errorMessage);
        setBarcode('');

    } finally {

        scanInProgressRef.current = false;
        setScanLoading(false);

        setTimeout(() => {
            barcodeRef.current?.focus();
        }, 150);
    }
};


const handleBarcodeChange = (event) => {

    const value = event.target.value;

    setBarcode(value);

    if (scanTimerRef.current) {
        clearTimeout(scanTimerRef.current);
    }

    if (!value.trim()) return;

    // Automatically process after scanner stops typing
    scanTimerRef.current = setTimeout(() => {

        handleScan(value);

    }, 300);
};


  const confirmDeleteScan = async () => {
    if (!deleteScan || !sessionId) return

    try {
      const response = await API.delete(
        `/box-label-generation/sessions/${sessionId}/scans/${deleteScan.scanId}`,
      )

      setScans(Array.isArray(response.data?.scans) ? response.data.scans : [])

      toast.success('Scanned part removed')
    } catch (error) {
      toast.error(getErrorMessage(error, 'Unable to delete scanned part'))
    } finally {
      setShowDeleteModal(false)
      setDeleteScan(null)
      barcodeRef.current?.focus()
    }
  }

  const resetScreen = () => {
    setSelectedBox(null)
    setScans([])
    setBarcode('')
    setStuffQuantity('')
    setSessionId(null)
    setGeneratedLabel(null)
    setShowLabel(false)
  }

  const handleClear = async () => {
    if (!sessionId) {
      resetScreen()
      return
    }

    try {
      await API.delete(`/box-label-generation/sessions/${sessionId}`)

      resetScreen()

      toast.success('Scanning session cleared')
    } catch (error) {
      toast.error(getErrorMessage(error, 'Unable to clear scanning session'))
    }
  }




  const handlePrintLabel = async () => {
    const element = document.getElementById('box-label-print-area')

    if (!element) {
      toast.error('Box label preview not found')
      return
    }

    const printWindow = window.open(
      '',
      '_blank',
      'width=900,height=600'
    )

    if (!printWindow) {
      toast.error('Please allow pop-ups to print the label')
      return
    }

    printWindow.document.write(`
    <!DOCTYPE html>
    <html>
    <head>
      <title>Box Label</title>

      <style>
        @page {
          size: 100mm 50mm;
          margin: 0;
        }

        * {
          box-sizing: border-box;
        }

        html, body {
          width: 100mm;
          height: 50mm;
          margin: 0;
          padding: 0;
          font-family: Arial, sans-serif;
          background: #fff;
          -webkit-print-color-adjust: exact !important;
          print-color-adjust: exact !important;
        }

        #box-label-print-area {
          width: 100mm !important;
          height: 50mm !important;
          max-width: 100mm !important;
          margin: 0 !important;
          padding: 2mm !important;
          border: 1.5px solid #111 !important;
          border-radius: 3mm !important;
          overflow: hidden !important;
          background: #fff !important;
          color: #111 !important;
        }

        .blg-label-heading {
          width: 100%;
          height: 8mm;
          min-height: 8mm;
          display: grid;
          grid-template-columns: 25mm 1fr 25mm;
          align-items: center;
          background: #06243b !important;
          color: #fff !important;
          border-radius: 2mm;
          margin-bottom: 1.5mm;
          padding: 0 2mm;
        }

        .blg-logo-container {
          width: 23mm;
          height: 6.5mm;
          display: flex;
          align-items: center;
          justify-content: center;
          background: #fff !important;
          border-radius: 1mm;
          overflow: hidden;
        }

        .blg-company-logo {
          display: block !important;
          width: 100% !important;
          height: 100% !important;
          max-width: 23mm !important;
          max-height: 6.5mm !important;
          object-fit: contain !important;
          padding: 0.5mm;
        }

        .blg-label-heading-text {
          text-align: center;
          font-size: 17pt;
          font-weight: 800;
          line-height: 1;
          white-space: nowrap;
        }

        .blg-header-spacer {
          width: 100%;
        }

        .blg-label-layout {
          display: grid;
          grid-template-columns: minmax(0, 1fr) 27mm;
          gap: 2mm;
          align-items: center;
          height: 34mm;
        }

        .blg-label-details {
          width: 100%;
          border: 1px solid #222;
        }

        .blg-label-details > div {
          display: grid;
          grid-template-columns: 45% 55%;
          height: 6.3mm;
          min-height: 6.3mm;
          border-bottom: 1px solid #222;
        }

        .blg-label-details > div:last-child {
          border-bottom: none;
        }

        .blg-label-details b {
          display: flex;
          align-items: center;
          white-space: nowrap;
          background: #e8e8e8 !important;
          border-right: 1px solid #222;
          padding: 0 1mm;
          font-size: 6.5pt;
          line-height: 1;
          font-weight: 800;
        }

        .blg-label-details span {
          display: flex;
          align-items: center;
          min-width: 0;
          padding: 0 1mm;
          font-size: 7.5pt;
          line-height: 1;
          font-weight: 700;
          overflow: hidden;
          overflow-wrap: anywhere;
        }

        .blg-label-qr {
          display: flex;
          justify-content: center;
          align-items: center;
          width: 27mm;
          height: 27mm;
        }

        .blg-label-qr svg {
          width: 26mm !important;
          height: 26mm !important;
          display: block;
        }
      </style>
    </head>

    <body>
      ${element.outerHTML}
    </body>
    </html>
  `)

    printWindow.document.close()

    // Wait until the company logo is loaded
    try {
      const images = Array.from(
        printWindow.document.images
      )

      await Promise.all(
        images.map((img) => {
          if (img.complete) {
            return img.decode
              ? img.decode().catch(() => { })
              : Promise.resolve()
          }

          return new Promise((resolve) => {
            img.onload = resolve
            img.onerror = resolve
          })
        })
      )

      printWindow.focus()

      setTimeout(() => {
        printWindow.print()
      }, 300)

    } catch (error) {
      printWindow.focus()
      printWindow.print()
    }

    printWindow.onafterprint = () => {
      printWindow.close()
    }
  }



 
const handleGenerate = async () => {
  if (!sessionId || !isComplete || loading) return

  const quantitySaved = await updateSessionQuantity(requiredCount)

  if (!quantitySaved) return

  try {
    setLoading(true)

    const response = await API.post(
      `/box-label-generation/sessions/${sessionId}/generate`
    )

    // Store generated label for preview
    setGeneratedLabel(response.data)
    setShowLabel(true)

    // Clear form and scanned grid after successful generation
    setSelectedBox(null)
    setSessionId(null)
    setScans([])
    setBarcode('')
    setStuffQuantity('')
    setSearch('')

    // Reset scan processing state
    scanInProgressRef.current = false

    if (scanTimerRef.current) {
      clearTimeout(scanTimerRef.current)
      scanTimerRef.current = null
    }

    toast.success('Box Label Generated Successfully')

  } catch (error) {
    toast.error(
      getErrorMessage(error, 'Unable to generate Box Label')
    )
  } finally {
    setLoading(false)
  }
}


  const filteredScans = useMemo(() => {
    const term = search.trim().toLowerCase()

    if (!term) return scans

    return scans.filter((item) =>
      [
        item.partNumber,
        item.partName,
        item.boxName,
        item.barcode,
        item.scannedOn,
      ].some((value) => String(value || '').toLowerCase().includes(term)),
    )
  }, [scans, search])

  const columns = [
    {
      name: 'S.NO',
      width: '65px',
      center: true,
      cell: (_row, index) => index + 1,
    },
    {
      name: 'PART NUMBER',
      selector: (row) => row.partNumber,
      sortable: true,
      minWidth: '130px',
    },
    {
      name: 'PART NAME',
      selector: (row) => row.partName,
      sortable: true,
      minWidth: '130px',
    },
    {
      name: 'BOX NAME',
      selector: (row) => row.boxName,
      sortable: true,
      minWidth: '110px',
    },
    {
      name: 'SCAN TIME',
      selector: (row) => row.scannedOn,
      sortable: true,
      minWidth: '165px',
      cell: (row) =>
        row.scannedOn
          ? new Date(row.scannedOn).toLocaleString('en-GB')
          : '-',
    },
    {
      name: 'ACTIONS',
      width: '90px',
      center: true,
      cell: (row) =>
        canDelete ? (
          <button
            type="button"
            className="blg-action-btn"
            title="Delete scan"
            onClick={() => {
              setDeleteScan(row)
              setShowDeleteModal(true)
            }}
          >
            <FaTrash />
          </button>
        ) : null,
    },
  ]

  const tableStyles = {
    rows: {
      style: {
        minHeight: '35px',
      },
    },
    headCells: {
      style: {
        backgroundColor: '#eef1f7',
        color: '#183153',
        fontSize: '10px',
        fontWeight: '700',
        textTransform: 'uppercase',
        justifyContent: 'center',
        paddingLeft: '8px',
        paddingRight: '8px',
      },
    },
    cells: {
      style: {
        fontSize: '11px',
        color: '#202938',
        justifyContent: 'center',
      },
    },
  }

  if (!canView) {
    return (
      <div className="blg-no-access">
        You don't have permission to view Box Label Generation.
      </div>
    )
  }

  return (
    <div className="box-label-generation-page">

      <CCard className="blg-card blg-details-card">
        <CCardBody>

          <div className="blg-section-title">
            BOX LABEL GENERATION DETAILS
          </div>

          <div className="blg-top-grid">

            <div className="blg-field">
              <label>Box Name <span>*</span></label>

              <Select
                classNamePrefix="blg-select"
                options={boxes.map((item) => ({
                  value: item.boxId,
                  label: item.boxName,
                  ...item,
                }))}
                value={selectedBox}
                onChange={startSession}
                placeholder="Select Box Name"
                isClearable
                isSearchable
                isDisabled={loading}
                styles={selectStyles}
                menuPortalTarget={document.body}
              />
            </div>

            <div className="blg-field">
              <label>Part Number <span>*</span></label>
              <CFormInput
                value={selectedBox?.partNumber || ''}
                placeholder="Part Number"
                readOnly
              />
            </div>

            <div className="blg-field">
              <label>Part Name</label>
              <CFormInput
                value={selectedBox?.partName || ''}
                placeholder="Part Name"
                readOnly
              />
            </div>

            <div className="blg-field">
              <label>UOM</label>
              <CFormInput
                value={selectedBox?.uomName || ''}
                placeholder="UOM"
                readOnly
              />
            </div>

            <div className="blg-field">
              <label>Stuff Quantity <span>*</span></label>

              <CFormInput
                type="number"
                min="1"
                step="1"
                value={stuffQuantity}
                onChange={handleQuantityChange}
                onBlur={() => updateSessionQuantity(stuffQuantity)}
                placeholder="Enter Stuff Quantity"
                disabled={!selectedBox || loading || !canGenerate}
              />
            </div>

          </div>

          <div className="blg-scan-progress-row">

            <div className="blg-scan-entry">
              <label>Scan Part Label / Barcode <span>*</span></label>

           
<form
    className="blg-scan-input-group"
    onSubmit={(e) => {
        e.preventDefault();
        handleScan(barcode);
    }}
>
    <CFormInput
        ref={barcodeRef}
        value={barcode}
        onChange={handleBarcodeChange}
        onFocus={initializeScanAudio}
      onKeyDown={(e) => {
    if (e.key === 'Enter') {
        e.preventDefault();

        initializeScanAudio();

        if (scanTimerRef.current) {
            clearTimeout(scanTimerRef.current);
            scanTimerRef.current = null;
        }

        handleScan(e.currentTarget.value);
    }
}}
        placeholder="Scan part barcode..."
        disabled={
            !canGenerate ||
            !sessionId ||
            isComplete ||
            scanLoading
        }
        autoComplete="off"
    />

    <CButton
        type="submit"
        className="blg-scan-btn"
        disabled={
            !canGenerate ||
            !sessionId ||
            isComplete ||
            scanLoading ||
            !barcode.trim()
        }
    >
        {scanLoading ? '...' : '▥'}
    </CButton>
</form>


              <div
                className={`blg-status ${isComplete
                  ? 'complete'
                  : selectedBox
                    ? 'ready'
                    : 'waiting'
                  }`}
              >
                <span className="blg-status-dot">✓</span>

                {isComplete
                  ? 'Required quantity completed. Ready to generate label.'
                  : selectedBox
                    ? 'Ready to scan...'
                    : 'Select a box to start scanning.'}
              </div>
            </div>

            <div className="blg-progress-card">

              <div className="blg-progress-title">
                <FaQrcode /> Box Progress
              </div>

              <div className="blg-progress-count">
                Scanned : <strong>{scannedCount}</strong> / {requiredCount || 0}
              </div>

              <div className="blg-progress-track">
                <div
                  className="blg-progress-fill"
                  style={{ width: `${progress}%` }}
                />
              </div>

              <div className="blg-progress-percent">
                {progress}%
              </div>

            </div>

          </div>

        </CCardBody>
      </CCard>

      <CCard className="blg-card blg-list-card">
        <CCardBody>

          <div className="blg-list-header">

            <div className="blg-section-title">
              SCANNED PARTS
            </div>

            <div className="blg-list-tools">

              <span
                className={`blg-count-badge ${isComplete ? 'done' : ''
                  }`}
              >
                {scannedCount} / {requiredCount || 0} Scanned
              </span>

              <CFormInput
                className="blg-search"
                placeholder="Search..."
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />

            </div>

          </div>

          <DataTable
            columns={columns}
            data={filteredScans}
            pagination
            paginationPerPage={10}
            paginationRowsPerPageOptions={[10,25,50]}
            responsive
            striped
            highlightOnHover
            customStyles={tableStyles}
            noDataComponent="No Scanned Parts Found"
          />

        </CCardBody>
      </CCard>

      <div className="blg-bottom-actions">

        <CButton
          className="blg-generate-btn"
          onClick={handleGenerate}
          disabled={!canGenerate || !isComplete || loading}
        >
          <FaPrint className="me-2" />
          {loading ? 'PROCESSING...' : 'GENERATE BOX LABEL'}
        </CButton>

        <CButton
          className="blg-clear-btn"
          onClick={handleClear}
          disabled={!selectedBox && !scans.length}
        >
          <FaEraser className="me-2" />
          CLEAR
        </CButton>

      </div>

      <CModal
        visible={showDeleteModal}
        onClose={() => setShowDeleteModal(false)}
        alignment="center"
        backdrop="static"
      >
        <CModalHeader>
          <CModalTitle className="text-danger fw-bold">
            Remove Scanned Part
          </CModalTitle>
        </CModalHeader>

        <CModalBody>
          Are you sure you want to remove this scanned barcode from the current box session?
        </CModalBody>

        <CModalFooter>
          <CButton
            color="secondary"
            onClick={() => setShowDeleteModal(false)}
          >
            CANCEL
          </CButton>

          <CButton
            color="danger"
            onClick={confirmDeleteScan}
          >
            DELETE
          </CButton>
        </CModalFooter>
      </CModal>

      <CModal
        visible={showLabel}
        onClose={() => setShowLabel(false)}
        alignment="center"
        size="lg"
      >
        <CModalHeader>
          <CModalTitle className="fw-bold">
            Generated Box Label
          </CModalTitle>
        </CModalHeader>

        <CModalBody>

          {generatedLabel && (
            <div
              className="blg-print-area"
              id="box-label-print-area"
            >




              <div className="blg-label-heading">

                <div className="blg-logo-container">
                  <img
                    src={CompanyLogo}
                    alt="FORVIA Faurecia"
                    className="blg-company-logo"
                  />
                </div>

                <span className="blg-label-heading-text">
                  BOX LABEL
                </span>

                <div className="blg-header-spacer" />

              </div>

              <div className="blg-label-layout">

                <div className="blg-label-details">

                  <div>
                    <b>LABEL ID</b>
                    <span>{generatedLabel.labelCode}</span>
                  </div>

                  <div>
                    <b>PART NUMBER</b>
                    <span>{generatedLabel.partNumber}</span>
                  </div>

                  <div>
                    <b>PART NAME</b>
                    <span>{generatedLabel.partName}</span>
                  </div>

                  <div>
                    <b>BOX NAME</b>
                    <span>{generatedLabel.boxName}</span>
                  </div>

                  <div>
                    <b>STUFF QUANTITY</b>
                    <span>{generatedLabel.stuffQuantity}</span>
                  </div>

                </div>

                <div className="blg-label-qr">
                  <QRCodeSVG
                    value={generatedLabel.qrPayload}
                    size={150}
                    level="M"
                    includeMargin
                  />
                </div>

              </div>

            </div>
          )}

        </CModalBody>

      <CModalFooter className="blg-label-footer">

  <CButton
    className="blg-save-pdf-btn"
    onClick={handlePrintLabel}
  >
    <FaDownload className="me-2" />
    Save as PDF
  </CButton>

  <CButton
    className="blg-print-btn"
    onClick={handlePrintLabel}
  >
    <FaPrint className="me-2" />
    Print
  </CButton>

  <CButton
    className="blg-cancel-btn"
    onClick={() => setShowLabel(false)}
  >
    <FaTimes className="me-2" />
    Cancel
  </CButton>

</CModalFooter>
      </CModal>

    </div>
  )
}

export default BoxLabelGeneration