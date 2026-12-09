import React, { useEffect, useState } from 'react'
import DataTable from 'react-data-table-component'
import {
  CButton,
  CCard,
  CCardBody,
  CCol,
  CFormInput,
  CRow,
  CTooltip,
  CModal,
  CModalBody,
} from '@coreui/react'
import { FaSearch, FaFileExcel, FaPrint } from 'react-icons/fa'
import { QRCodeSVG } from 'qrcode.react'
import { toast } from 'react-toastify'
import * as XLSX from 'xlsx'
import API from '../../api.js'
import '../../assets/CSS/user.css'

const Reports = () => {
  const [reports, setReports] = useState([])
  const [filtered, setFiltered] = useState([])
  const [loading, setLoading] = useState(false)
  const [currentPage, setCurrentPage] = useState(1)
  const [rowsPerPage, setRowsPerPage] = useState(10)
  const [totalRecords, setTotalRecords] = useState(0)
  const [tableSearch, setTableSearch] = useState('')

  const [filters, setFilters] = useState({
    fromDate: '',
    toDate: '',
    despatchId: '',
  })


  const [showVerifiedModal, setShowVerifiedModal] = useState(false)
  const [verifiedInvoice, setVerifiedInvoice] = useState('')
  const [verifiedParts, setVerifiedParts] = useState([])

  const openReprint = (row) => {
    const invoiceNumber = row.invoice_Number || row.despatch_ID || ''

    if (!invoiceNumber) {
      toast.error('No invoice/despatch number found for this record')
      return
    }

    // Build the same part/quantity list used by the Web and Mobility
    // verification labels. Reports normally contain one row per part.
    const invoiceParts = reports
      .filter(
        (r) =>
          String(r.invoice_Number || r.despatch_ID || '') ===
          String(invoiceNumber)
      )
      .map((r) => ({
        partNumber: r.part_Number || '',
        quantity: Number(r.part_Qty ?? r.invoice_Qty ?? 0),
      }))
      .filter((p) => p.partNumber || p.quantity)

    // If the API returned only the clicked row for this invoice,
    // still show that row in the reprint label.
    const partsForLabel =
      invoiceParts.length > 0
        ? invoiceParts
        : [
          {
            partNumber: row.part_Number || '',
            quantity: Number(row.part_Qty ?? row.invoice_Qty ?? 0),
          },
        ]

    setVerifiedInvoice(invoiceNumber)
    setVerifiedParts(partsForLabel)
    setShowVerifiedModal(true)
  }

  const handlePrintVerified = () => {
    const printContent =
      document.getElementById('verified-print-label')?.innerHTML

    if (!printContent) return

    const printWindow = window.open('', '', 'width=500,height=650')

    printWindow.document.write(`
      <html>
        <head>
          <title>Verified Invoice</title>
          <style>
            @page {
              size: 100mm 65mm;
              margin: 0;
            }

            html,
            body {
              width: 100mm;
              height: 65mm;
              margin: 0;
              padding: 0;
            }

            body {
              font-family: Arial, sans-serif;
              background: #fff;
            }

            .verified-label-preview {
              width: 100mm;
              height: 65mm;
              padding: 3mm 4mm;
              display: flex;
              flex-direction: column;
              align-items: center;
              justify-content: flex-start;
              overflow: hidden;
              box-sizing: border-box;
              background: #fff;
              border: 1px solid #22c55e;
              border-radius: 2mm;
            }

            .verified-symbol {
              flex: 0 0 auto;
              color: #16a34a;
              font-size: 32px;
              font-weight: 900;
              line-height: 1;
              margin: 0;
            }

            .verified-text {
              flex: 0 0 auto;
              color: #16a34a;
              font-size: 15px;
              font-weight: 800;
              line-height: 1.15;
              margin-top: 2px;
              text-align: center;
              white-space: nowrap;
            }

            .verified-invoice-no {
              flex: 0 0 auto;
              color: #111827;
              font-size: 11px;
              font-weight: 700;
              line-height: 1;
              margin-top: 6px;
            }

            .verified-parts-modal {
              flex: 0 0 auto;
              width: 92%;
              max-width: 340px;
              height: 72px;
              max-height: 72px;
              margin: 6px auto 0;
              overflow: hidden;
              border-top: 1px solid #d1d5db;
              border-bottom: 1px solid #d1d5db;
              box-sizing: border-box;
            }

            .verified-parts-header,
            .verified-part-modal-row {
              display: flex;
              justify-content: space-between;
              align-items: center;
              width: 100%;
              box-sizing: border-box;
            }

            .verified-parts-header {
              min-height: 16px;
              padding: 2px 7px;
              background: #f3f4f6;
              font-size: 8px;
              font-weight: 700;
              color: #6b7280;
            }

            .verified-part-modal-row {
              min-height: 18px;
              padding: 2px 7px;
              border-top: 1px solid #e5e7eb;
            }

            .verified-part-modal-number {
              flex: 1 1 auto;
              min-width: 0;
              text-align: left;
              font-size: 9px;
              font-weight: 700;
              color: #111827;
              white-space: nowrap;
              overflow: hidden;
              text-overflow: ellipsis;
            }

            .verified-part-modal-qty {
              flex: 0 0 42px;
              width: 42px;
              text-align: right;
              font-size: 9px;
              font-weight: 700;
              color: #111827;
            }

            /* QR uses the remaining vertical space in the 100mm x 65mm label. */
            .verified-qr {
              flex: 1 1 auto;
              min-height: 0;
              width: 100%;
              margin-top: 2mm;
              display: flex;
              align-items: center;
              justify-content: center;
              overflow: hidden;
            }

            .verified-qr svg {
              width: min(28mm, 100%) !important;
              height: min(28mm, 100%) !important;
              max-width: 100% !important;
              max-height: 100% !important;
              display: block;
            }

            @media print {
              body {
                margin: 0;
                padding: 0;
              }
            }
          </style>
        </head>
        <body>${printContent}</body>
      </html>
    `)

    printWindow.document.close()
    printWindow.focus()

    setTimeout(() => {
      printWindow.print()
      printWindow.close()
    }, 500)
  }
  // ------------------------------------------------------------------------

  useEffect(() => {
    loadReports(filters, 1, rowsPerPage, '')
  }, [])
  const loadReports = async (
    f = filters,
    page = currentPage,
    pageSize = rowsPerPage,
    search = tableSearch,
  ) => {
    setLoading(true)

    try {
      const res = await API.get('/reports', {
        params: {
          ...f,
          page,
          pageSize,
          search: search?.trim() || '',
        },
      })

      const data = res.data?.data || []

      setReports(data)
      setFiltered(data)
      setTotalRecords(res.data?.totalRecords || 0)
    } catch (error) {
      console.error('Failed to load reports:', error)
      toast.error('Failed to load reports')
    } finally {
      setLoading(false)
    }
  }

  const handleSearch = () => {
    if (filters.fromDate && filters.toDate) {
      const from = new Date(filters.fromDate)
      const to = new Date(filters.toDate)

      if (to < from) {
        toast.error('To date should not be earlier than From date')
        return
      }
    }

    setCurrentPage(1)
    setTableSearch('')

    loadReports(filters, 1, rowsPerPage, '')
  }

  const handleTableSearchChange = (e) => {
    const value = e.target.value

    setTableSearch(value)
    setCurrentPage(1)

    loadReports(filters, 1, rowsPerPage, value)
  }

  const handleExportExcel = async () => {
    try {
      setLoading(true)

      const res = await API.get('/reports/export', {
        params: {
          ...filters,
          search: tableSearch?.trim() || '',
        },
      })

      const dataToExport = res.data?.data || []

      if (dataToExport.length === 0) {
        toast.warning('No data to export')
        return
      }

      const rows = dataToExport.map((r, i) => ({
        'SL.NO': i + 1,
        'DESPATCH ID': r.despatch_ID || '-',
        'INVOICE NO': r.invoice_Number || '-',
        'PART NO': r.part_Number || '-',
        'INVOICE QTY': r.invoice_Qty ?? 0,
        'BOX QTY': r.box_Qty ?? 0,
        'PART QTY': r.part_Qty ?? 0,
        STATUS: r.status || '-',
        TIME: r.time || '-',
        'USER NAME': r.user_Name || '-',
        GATE: r.gate || '-',
        'GATE OUT STATUS': r.gate_Out_Status || '-',
        'GATE OUT NO': r.gate_Out_No || '-',
      }))

      const ws = XLSX.utils.json_to_sheet(rows)
      const wb = XLSX.utils.book_new()

      XLSX.utils.book_append_sheet(wb, ws, 'Reports')
      XLSX.writeFile(
        wb,
        `Report_${new Date().toISOString().slice(0, 10)}.xlsx`,
      )
    } catch (error) {
      console.error('Export failed:', error)
      toast.error('Failed to export report')
    } finally {
      setLoading(false)
    }
  }

  const StatusBadge = ({ value, type }) => {
    const bg =
      type === 'danger'
        ? '#fde8e8'
        : type === 'warning'
          ? '#fff3cd'
          : type === 'success'
            ? '#e8f8f0'
            : '#f0f0f0'

    const color =
      type === 'danger'
        ? '#e53935'
        : type === 'warning'
          ? '#e65100'
          : type === 'success'
            ? '#27ae60'
            : '#666'

    return (
      <span
        style={{
          padding: '3px 10px',
          borderRadius: '20px',
          fontSize: '11px',
          fontWeight: '700',
          display: 'inline-block',
          background: bg,
          color,
        }}
      >
        {value || '-'}
      </span>
    )
  }

  const TooltipCell = ({ value }) => (
    <CTooltip content={value || '-'}>
      <div
        style={{
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
          width: '100%',
          textAlign: 'center',
        }}
      >
        {value || '-'}
      </div>
    </CTooltip>
  )

  const columns = [
    {
      name: 'S.NO',
      width: '90px',
      cell: (_, i) => (
        <div style={{ textAlign: 'center', width: '100%' }}>
          {(currentPage - 1) * rowsPerPage + i + 1}
        </div>
      ),
    },
    {
      name: 'DISPATCH ID',
      center: true,
      width: '150px',
      sortable: true,
      cell: (r) => <TooltipCell value={r.despatch_ID} />,
    },
    {
      name: 'INVOICE NO',
      center: true,
      width: '145px',
      sortable: true,
      cell: (r) => <TooltipCell value={r.invoice_Number} />,
    },
    {
      name: 'PART NO',
      center: true,
      width: '145px',
      sortable: true,
      cell: (r) => <TooltipCell value={r.part_Number} />,
    },
    {
      name: 'INVOICE QTY',
      center: true,
      width: '140px',
      cell: (r) => <TooltipCell value={r.invoice_Qty} />,
    },
    {
      name: 'BOX QTY',
      center: true,
      width: '100px',
      cell: (r) => <TooltipCell value={r.box_Qty} />,
    },
    {
      name: 'PART QTY',
      center: true,
      width: '120px',
      cell: (r) => <TooltipCell value={r.part_Qty} />,
    },
    {
      name: 'STATUS',
      center: true,
      width: '130px',
      cell: (r) => (
        <CTooltip content={r.status}>
          <div style={{ width: '100%', textAlign: 'center' }}>
            <StatusBadge
              value={r.status}
              type={
                r.status === 'ACTIVATE'
                  ? 'success'
                  : r.status === 'DEACTIVATE'
                    ? 'warning'
                    : 'danger'
              }
            />
          </div>
        </CTooltip>
      ),
    },
    {
      name: 'TIME',
      center: true,
      width: '170px',
      cell: (r) => <TooltipCell value={r.time} />,
    },
    {
      name: 'USER NAME',
      center: true,
      width: '120px',
      cell: (r) => <TooltipCell value={r.user_Name} />,
    },
    {
      name: 'GATE NO',
      center: true,
      width: '100px',
      cell: (r) => <TooltipCell value={r.gate} />,
    },
    {
      name: 'GATE OUT STATUS',
      center: true,
      width: '170px',
      cell: (r) => (
        <CTooltip content={r.gate_Out_Status}>
          <div style={{ width: '100%', textAlign: 'center' }}>
            <StatusBadge
              value={r.gate_Out_Status}
              type={r.gate_Out_Status === 'Verified' ? 'success' : 'warning'}
            />
          </div>
        </CTooltip>
      ),
    },
    {
      name: 'GATE OUT NO',
      center: true,
      width: '160px',
      cell: (r) => <TooltipCell value={r.gate_Out_No} />,
    },
    {
      name: 'REPRINT',
      center: true,
      width: '110px',
      cell: (r) => {
        // Reprint is only meaningful once the part scan for this invoice
        // has actually been confirmed (PartScan.jsx's Confirm button),
        // which is what is_Part_Scan_Completed reflects from the backend.
        // Before that there's no verified record yet, so no button is
        // shown at all — not even a disabled one — to avoid implying
        // reprinting is possible when it isn't.
        if (!r.is_Part_Scan_Completed) {
          return <span className="text-muted">-</span>
        }

        return (
          <CTooltip content="Reprint verification label">
            <CButton
              size="sm"
              className="scan-save-btn"
              onClick={() => openReprint(r)}
            >
              <FaPrint />
            </CButton>
          </CTooltip>
        )
      },
    },
  ]

  const customStyles = {
    headRow: {
      style: {
        backgroundColor: '#f3f1fb',
      },
    },
    headCells: {
      style: {
        justifyContent: 'center',
        textAlign: 'center',
        fontSize: '11px',
        fontWeight: '700',
        color: '#0b4bd3',
      },
    },
    cells: {
      style: {
        justifyContent: 'center',
        textAlign: 'center',
        fontSize: '12px',
      },
    },
    rows: {
      style: {
        minHeight: '56px',
      },
    },
  }

  return (
    <div className="user-master-page reports-page">
      <CCard className="user-form-card mb-3">
        <CCardBody>
          <CRow className="align-items-end g-2">
            <CCol md={3}>
              <label className="form-label mb-1">From</label>

              <CFormInput
                type="date"
                value={filters.fromDate}
                onChange={(e) =>
                  setFilters((p) => ({ ...p, fromDate: e.target.value }))
                }
                onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
              />
            </CCol>

            <CCol md={3}>
              <label className="form-label mb-1">To</label>

              <CFormInput
                type="date"
                value={filters.toDate}
                onChange={(e) =>
                  setFilters((p) => ({ ...p, toDate: e.target.value }))
                }
                onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
              />
            </CCol>

            <CCol md={3}>
              <label className="form-label mb-1">Dispatch ID</label>

              <CFormInput
                placeholder="Enter Dispatch ID"
                value={filters.despatchId}
                onChange={(e) =>
                  setFilters((p) => ({ ...p, despatchId: e.target.value }))
                }
                onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
              />
            </CCol>

            <CCol md={3}>
              <CButton
                className="scan-save-btn w-100 mt-3"
                onClick={handleSearch}
                disabled={loading}
              >
                <FaSearch className="me-2" />
                {loading ? 'Loading…' : 'Search'}
              </CButton>
            </CCol>
          </CRow>
        </CCardBody>
      </CCard>

      <CCard className="table-card">
        <CCardBody>
          <div className="d-flex justify-content-end align-items-center mb-3 gap-2">
            <CButton
              className="scan-cancel-btn"
              onClick={handleExportExcel}
              style={{ whiteSpace: 'nowrap' }}
            >
              <FaFileExcel className="me-10" /> Export Excel
            </CButton>

            <CFormInput
              style={{ maxWidth: '280px' }}
              placeholder="Filter by Invoice / Part / Despatch ID"
              value={tableSearch}
              onChange={handleTableSearchChange}
            />
          </div>

          <DataTable
            columns={columns}
            data={reports}
            customStyles={customStyles}
            progressPending={loading}
            pagination
            paginationServer
            paginationTotalRows={totalRecords}
            paginationPerPage={rowsPerPage}
            paginationDefaultPage={currentPage}
            paginationRowsPerPageOptions={[10,25,50]}
            onChangePage={(page) => {
              setCurrentPage(page)
              loadReports(filters, page, rowsPerPage, tableSearch)
            }}

            onChangeRowsPerPage={(perPage, page) => {
              setRowsPerPage(perPage)
              setCurrentPage(page)
              loadReports(filters, page, perPage, tableSearch)
            }}

            responsive
            striped
            highlightOnHover
            persistTableHead
            noDataComponent={
              <div style={{ padding: '40px', color: '#aaa' }}>
                No records found
              </div>
            }
          />
        </CCardBody>
      </CCard>

      {/* Reprint verification modal — identical structure/print logic to
          PartScan's post-Confirm modal, triggered here per-row instead of
          after a live confirm action. */}
      <CModal
        visible={showVerifiedModal}
        onClose={() => setShowVerifiedModal(false)}
        alignment="center"
        backdrop="static"
      >
        <CModalBody className="text-center p-4">
          <div id="verified-print-label">
            <div className="verified-label-preview">
              <div className="verified-symbol">✓</div>

              <div className="verified-text">
                VERIFIED WITH
                <br />
                PHYSICAL SCANNED LOT
              </div>

              <div className="verified-invoice-no">
                Invoice No : {verifiedInvoice}
              </div>

              <div className="verified-parts-modal">
                <div className="verified-parts-header">
                  <span>Part Number</span>
                  <span>Qty</span>
                </div>

                {verifiedParts.map((item, index) => (
                  <div className="verified-part-modal-row" key={index}>
                    <span className="verified-part-modal-number">
                      {item.partNumber || '-'}
                    </span>
                    <span className="verified-part-modal-qty">
                      {item.quantity || 0}
                    </span>
                  </div>
                ))}
              </div>

              {/* QR CODE - automatically fits the remaining label space */}
              <div className="verified-qr">
                <QRCodeSVG
                  value={JSON.stringify({
                    invoice: verifiedInvoice,
                    parts: verifiedParts,
                  })}
                  size={80}
                  level="H"
                  includeMargin
                />
              </div>
            </div>
          </div>

          <div className="d-flex justify-content-center gap-2 mt-4 verified-buttons">
            <CButton color="success" onClick={handlePrintVerified}>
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

export default Reports
