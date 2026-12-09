
import React, { useCallback, useEffect, useState, useRef } from 'react';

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
} from '@coreui/react';

import DataTable from 'react-data-table-component';
import { QRCodeSVG } from 'qrcode.react';

import {
  FaSearch,
  FaFileExcel,
  FaPrint,
  FaDownload,
  FaTimes,
} from 'react-icons/fa';

import { toast } from 'react-toastify';
import * as XLSX from 'xlsx';

import API from '../../api.js';
import CompanyLogo from '../../assets/images/labelimage.png';

import '../../assets/CSS/boxlabelreport.css';


const BoxLabelReport = () => {
 
const customStyles = {
  table: {
    style: {
      backgroundColor: '#ffffff',
      borderRadius: '4px',
    },
  },

  tableWrapper: {
    style: {
      display: 'block',
      overflowX: 'auto',
    },
  },

  headRow: {
    style: {
      minHeight: '42px',
      backgroundColor: '#eef2fb',
      borderBottom: '1px solid #dce3ef',
    },
  },

  headCells: {
    style: {
      backgroundColor: '#eef2fb',
      color: '#17346b',
      fontSize: '12px',
      fontWeight: '700',
      textTransform: 'uppercase',
      justifyContent: 'center',
      textAlign: 'center',
      paddingLeft: '10px',
      paddingRight: '10px',
      whiteSpace: 'nowrap',
    },
  },

  rows: {
    style: {
      minHeight: '43px',
      fontSize: '12px',
      fontWeight: '500',
      color: '#202938',
      backgroundColor: '#ffffff',
      borderBottom: '1px solid #e1e6ef',
    },

    stripedStyle: {
      backgroundColor: '#f1f7fc',
    },

    highlightOnHoverStyle: {
      backgroundColor: '#e8f1ff',
      transition: 'background-color 0.2s ease',
    },
  },

  cells: {
    style: {
      fontSize: '12px',
      fontWeight: '500',
      color: '#202938',
      justifyContent: 'center',
      textAlign: 'center',
      paddingLeft: '10px',
      paddingRight: '10px',
    },
  },

  pagination: {
    style: {
      minHeight: '55px',
      borderTop: '1px solid #e1e6ef',
      color: '#555e6e',
      fontSize: '12px',
    },

    pageButtonsStyle: {
      borderRadius: '5px',
      height: '30px',
      width: '30px',
      padding: '4px',
      margin: '2px',
      color: '#164b9b',
      fill: '#164b9b',

      '&:disabled': {
        color: '#b8bec9',
        fill: '#b8bec9',
      },

      '&:hover:not(:disabled)': {
        backgroundColor: '#e8f1ff',
      },
    },
  },
};

  // =========================================
  // STATES
  // =========================================

  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [partName, setPartName] = useState('');

  const [reportData, setReportData] = useState([]);
  const [loading, setLoading] = useState(false);

  // SERVER PAGINATION
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [totalRows, setTotalRows] = useState(0);

  // Reset DataTable pagination after searching
  const [resetPaginationToggle, setResetPaginationToggle] =
    useState(false);

  // LABEL PREVIEW
  const [selectedLabel, setSelectedLabel] = useState(null);
  const [showLabel, setShowLabel] = useState(false);
  const [tableSearch, setTableSearch] = useState('');


  // =========================================
  // API PARAMETERS
  // =========================================

  const getParams = useCallback(
    (currentPage, currentSize, filters = {}) => {

      const selectedFromDate =
        filters.fromDate ?? fromDate;

      const selectedToDate =
        filters.toDate ?? toDate;

      const selectedPartName =
        filters.partName ?? partName;

      return {
        fromDate: selectedFromDate || undefined,
        toDate: selectedToDate || undefined,
        partName: selectedPartName.trim() || undefined,
        page: currentPage,
        pageSize: currentSize,
      };
    },
    [fromDate, toDate, partName]
  );


  // =========================================
  // LOAD REPORT - SERVER PAGINATION
  // =========================================

  const loadReport = useCallback(
    async (
      currentPage = 1,
      currentSize = 10,
      filters = {}
    ) => {

      const selectedFromDate =
        filters.fromDate ?? fromDate;

      const selectedToDate =
        filters.toDate ?? toDate;

      if (
        selectedFromDate &&
        selectedToDate &&
        selectedFromDate > selectedToDate
      ) {
        toast.error(
          'From Date cannot be greater than To Date'
        );
        return;
      }

      try {

        setLoading(true);

        const response = await API.get(
          '/box-label-generation/report',
          {
            params: getParams(
              currentPage,
              currentSize,
              filters
            ),
          }
        );

        const result = response.data;

        // TABLE DATA
        setReportData(
          Array.isArray(result?.data)
            ? result.data
            : []
        );

        // TOTAL RECORDS
        // Supports both pagination.totalRecords
        // and totalCount response formats.

        const total =
          result?.pagination?.totalRecords ??
          result?.pagination?.totalCount ??
          result?.totalCount ??
          result?.totalRecords ??
          0;

        setTotalRows(Number(total));

        setPage(currentPage);
        setPageSize(currentSize);

      } catch (error) {

        console.error(
          'Box Label Report Error:',
          error
        );

        toast.error(
          error.response?.data?.message ||
          (typeof error.response?.data === 'string'
            ? error.response.data
            : 'Unable to load Box Label Report')
        );

        setReportData([]);
        setTotalRows(0);

      } finally {

        setLoading(false);

      }

    },
    [fromDate, toDate, getParams]
  );


  // =========================================
  // INITIAL LOAD
  // =========================================

const initialLoadRef = useRef(false);

useEffect(() => {
  if (initialLoadRef.current) return;

  initialLoadRef.current = true;

  loadReport(1, 10, {
    fromDate: '',
    toDate: '',
    partName: ''
  });

}, [loadReport]);


  // =========================================
  // SEARCH
  // =========================================

  const handleSearch = () => {

    if (
      fromDate &&
      toDate &&
      fromDate > toDate
    ) {
      toast.error(
        'From Date cannot be greater than To Date'
      );
      return;
    }

    setPage(1);

    setResetPaginationToggle(
      previous => !previous
    );

    loadReport(1, pageSize);

  };


  // =========================================
  // CLEAR FILTERS
  // =========================================

  const handleClear = () => {

    setFromDate('');
    setToDate('');
    setPartName('');

    setPage(1);

    setResetPaginationToggle(
      previous => !previous
    );

    loadReport(1, pageSize, {
      fromDate: '',
      toDate: '',
      partName: '',
    });

  };


  // =========================================
  // PAGE CHANGE
  // =========================================

  const handlePageChange = (newPage) => {

    setPage(newPage);

    loadReport(
      newPage,
      pageSize
    );

  };


  // =========================================
  // ROWS PER PAGE CHANGE
  // =========================================

  const handlePerRowsChange = (
    newPageSize,
    currentPage
  ) => {

    setPageSize(newPageSize);
    setPage(1);

    setResetPaginationToggle(
      previous => !previous
    );

    loadReport(
      1,
      newPageSize
    );

  };


  // =========================================
  // EXPORT EXCEL
  // =========================================

  
const handleExportExcel = async () => {
  if (fromDate && toDate && fromDate > toDate) {
    toast.error('Invalid date range');
    return;
  }

  try {
    setLoading(true);

    const response = await API.get(
      '/box-label-generation/report/export',
      {
        params: {
          fromDate: fromDate || undefined,
          toDate: toDate || undefined,
          partName: partName.trim() || undefined,
        },
      }
    );

    const exportData = Array.isArray(response.data)
      ? response.data
      : response.data?.data || [];

    // Apply the same search filter used by the grid
    const search = tableSearch.trim().toLowerCase();

    const filteredExportData = exportData.filter((item) => {
      if (!search) return true;

      return (
        String(item.labelCode || '').toLowerCase().includes(search) ||
        String(item.partNumber || '').toLowerCase().includes(search) ||
        String(item.partName || '').toLowerCase().includes(search) ||
        String(item.boxName || '').toLowerCase().includes(search)
      );
    });

    if (filteredExportData.length === 0) {
      toast.warning('No matching records available for export');
      return;
    }

    const rows = filteredExportData.map((item, index) => ({
      'S.NO': index + 1,
      'LABEL ID': item.labelCode,
      'PART NUMBER': item.partNumber,
      'PART NAME': item.partName,
      'BOX NAME': item.boxName,
      'STUFF QUANTITY': item.stuffQuantity,
      'UOM': item.uomName || '',
      'GENERATED ON': item.generatedOn
        ? new Date(item.generatedOn).toLocaleString('en-GB')
        : '',
    }));

    const worksheet = XLSX.utils.json_to_sheet(rows);

    worksheet['!cols'] = [
      { wch: 8 },
      { wch: 25 },
      { wch: 20 },
      { wch: 25 },
      { wch: 25 },
      { wch: 18 },
      { wch: 12 },
      { wch: 22 },
    ];

    const workbook = XLSX.utils.book_new();

    XLSX.utils.book_append_sheet(
      workbook,
      worksheet,
      'Box Label Report'
    );

    XLSX.writeFile(workbook, 'Box_Label_Report.xlsx');

    toast.success(
      `${filteredExportData.length} records exported successfully`
    );

  } catch (error) {
    console.error('Excel Export Error:', error);

    toast.error(
      error.response?.data?.message ||
      'Excel export failed'
    );

  } finally {
    setLoading(false);
  }
};



  // =========================================
  // REPRINT LABEL
  // =========================================

  const handleReprint = async (row) => {

    try {

      setLoading(true);

      const response = await API.get(
        `/box-label-generation/report/${row.labelId}`
      );

      setSelectedLabel(response.data);
      setShowLabel(true);

    } catch (error) {

      console.error(
        'Reprint Error:',
        error
      );

      toast.error(
        error.response?.data?.message ||
        'Unable to retrieve label'
      );

    } finally {

      setLoading(false);

    }

  };


  // =========================================
  // PRINT LABEL
  // =========================================

  const handlePrint = async () => {

    const element = document.getElementById(
      'blgr-print-area'
    );

    if (!element) {
      toast.error('Label preview not found');
      return;
    }

    const printWindow = window.open(
      '',
      '_blank',
      'width=900,height=700'
    );

    if (!printWindow) {
      toast.error(
        'Please allow pop-ups to print the label'
      );
      return;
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

          html,
          body {
            width: 100mm;
            height: 50mm;
            margin: 0;
            padding: 0;
            font-family: Arial, sans-serif;
            background: white;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }

          #blgr-print-area {
            width: 100mm !important;
            height: 50mm !important;
            max-width: 100mm !important;
            padding: 2mm !important;
            margin: 0 !important;
            border: 1.5px solid #111 !important;
            border-radius: 3mm !important;
            overflow: hidden !important;
            background: white !important;
          }

          .blgr-label-heading {
            height: 8mm !important;
            display: grid !important;
            grid-template-columns: 25mm 1fr 25mm !important;
            align-items: center !important;
            background: #06243b !important;
            color: white !important;
            border-radius: 2mm !important;
            margin-bottom: 1.5mm !important;
            padding: 0 2mm !important;
          }

          .blgr-logo-container {
            width: 23mm !important;
            height: 6.5mm !important;
            background: white !important;
            display: flex !important;
            align-items: center !important;
            justify-content: center !important;
            overflow: hidden !important;
            border-radius: 1mm !important;
          }

          .blgr-company-logo {
            width: 100% !important;
            height: 100% !important;
            object-fit: contain !important;
          }

          .blgr-label-heading-text {
            text-align: center !important;
            font-size: 17pt !important;
            font-weight: 800 !important;
            white-space: nowrap !important;
          }

          .blgr-label-layout {
            display: grid !important;
            grid-template-columns: minmax(0, 1fr) 27mm !important;
            gap: 2mm !important;
            align-items: center !important;
            height: 34mm !important;
          }

          .blgr-label-details {
            width: 100% !important;
            border: 1px solid #222 !important;
          }

          .blgr-label-details > div {
            display: grid !important;
            grid-template-columns: 45% 55% !important;
            height: 6.3mm !important;
            border-bottom: 1px solid #222 !important;
          }

          .blgr-label-details > div:last-child {
            border-bottom: none !important;
          }

          .blgr-label-details b {
            display: flex !important;
            align-items: center !important;
            background: #e8e8e8 !important;
            border-right: 1px solid #222 !important;
            padding: 0 1mm !important;
            font-size: 6.5pt !important;
            font-weight: 800 !important;
            white-space: nowrap !important;
          }

          .blgr-label-details span {
            display: flex !important;
            align-items: center !important;
            padding: 0 1mm !important;
            font-size: 7.5pt !important;
            font-weight: 700 !important;
            overflow-wrap: anywhere !important;
          }

          .blgr-label-qr {
            width: 27mm !important;
            height: 27mm !important;
            display: flex !important;
            align-items: center !important;
            justify-content: center !important;
          }

          .blgr-label-qr svg {
            width: 26mm !important;
            height: 26mm !important;
          }

        </style>
      </head>

      <body>
        ${element.outerHTML}
      </body>
      </html>
    `);

    printWindow.document.close();

    const images = Array.from(
      printWindow.document.images
    );

    await Promise.all(
      images.map((img) => {

        if (img.complete) {
          return img.decode
            ? img.decode().catch(() => {})
            : Promise.resolve();
        }

        return new Promise((resolve) => {
          img.onload = resolve;
          img.onerror = resolve;
        });

      })
    );

    printWindow.focus();

    printWindow.onafterprint = () => {
      printWindow.close();
    };

    setTimeout(() => {
      printWindow.print();
    }, 300);

  };
const filteredReportData = reportData.filter((item) => {
  const search = tableSearch.trim().toLowerCase();

  if (!search) return true;

  return (
    item.labelCode?.toLowerCase().includes(search) ||
    item.partNumber?.toLowerCase().includes(search) ||
    item.partName?.toLowerCase().includes(search) ||
    item.boxName?.toLowerCase().includes(search)
  );
});

  // =========================================
  // TABLE COLUMNS
  // =========================================

  const columns = [

    {
      name: 'S.NO',
      width: '75px',
      center: true,
      cell: (row, index) =>
        (page - 1) * pageSize + index + 1,
    },

    {
      name: 'LABEL ID',
      selector: (row) => row.labelCode,
      sortable: true,
      minWidth: '145px',
    },

    {
      name: 'PART NUMBER',
      selector: (row) => row.partNumber,
      sortable: true,
      minWidth: '140px',
    },

    {
      name: 'PART NAME',
      selector: (row) => row.partName,
      sortable: true,
      minWidth: '140px',
    },

    {
      name: 'BOX NAME',
      selector: (row) => row.boxName,
      sortable: true,
      minWidth: '140px',
    },

    {
      name: 'STUFF QUANTITY',
      selector: (row) => row.stuffQuantity,
      sortable: true,
      center: true,
      minWidth: '140px',
    },

    {
      name: 'ACTION',
      width: '125px',
      center: true,

      cell: (row) => (
        <button
          type="button"
          className="blgr-reprint-btn"
          onClick={() => handleReprint(row)}
          disabled={loading}
        >
          <FaPrint className="me-1" />
          Reprint
        </button>
      ),
    },

  ];


  // =========================================
  // TABLE STYLES
  // =========================================

 

  // =========================================
  // UI
  // =========================================

  return (

    <div className="box-label-report-page">

      {/* FILTER SECTION */}

      <CCard className="blgr-filter-card">

        <CCardBody>

          <div className="blgr-filter-grid">

            <div className="blgr-filter-field">

              <label>From Date</label>

              <CFormInput
                type="date"
                value={fromDate}
                max={toDate || undefined}
                onChange={(e) =>
                  setFromDate(e.target.value)
                }
              />

            </div>


            <div className="blgr-filter-field">

              <label>To Date</label>

              <CFormInput
                type="date"
                value={toDate}
                min={fromDate || undefined}
                onChange={(e) =>
                  setToDate(e.target.value)
                }
              />

            </div>


            <div className="blgr-filter-field">

              <label>Part Name</label>

              <CFormInput
                type="text"
                placeholder="Search by Part Name..."
                value={partName}
                onChange={(e) =>
                  setPartName(e.target.value)
                }
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    handleSearch();
                  }
                }}
              />

            </div>


            <div className="blgr-filter-actions">

              <CButton
                className="blgr-search-btn"
                onClick={handleSearch}
                disabled={loading}
              >
                <FaSearch className="me-2" />
                Search
              </CButton>


              <CButton
                className="blgr-clear-filter-btn"
                onClick={handleClear}
                disabled={loading}
              >
                Clear
              </CButton>

            </div>

          </div>

        </CCardBody>

      </CCard>


      {/* REPORT GRID */}

      <CCard className="blgr-report-card">

        <CCardBody>

        <div className="blgr-report-toolbar">

  <div className="blgr-report-count">
    Total Labels: <strong>{totalRows}</strong>
  </div>

  <div className="blgr-report-toolbar-right">

    <CButton
      className="blgr-export-btn"
      onClick={handleExportExcel}
      disabled={loading || totalRows === 0}
    >
      <FaFileExcel className="me-2" />
      Export Excel
    </CButton>

    <CFormInput
      type="text"
      className="blgr-table-search"
      placeholder="Filter by Label ID / Part / Box Name"
      value={tableSearch}
      onChange={(e) => setTableSearch(e.target.value)}
    />

  </div>

</div>

          {/* SERVER SIDE DATATABLE */}

          <DataTable

            columns={columns}

      data={filteredReportData}

            // Loading
            progressPending={loading}

            progressComponent={
              <div className="p-4">
                Loading Box Label Report...
              </div>
            }

            // Server-side pagination
            pagination
            paginationServer

            paginationTotalRows={totalRows}

            paginationDefaultPage={1}

            paginationPerPage={pageSize}

            paginationResetDefaultPage={
              resetPaginationToggle
            }

            paginationRowsPerPageOptions={[
             10,25,50
            ]}

            // Pagination events
            onChangePage={handlePageChange}

            onChangeRowsPerPage={
              handlePerRowsChange
            }

            // Table settings
            responsive
            striped
            highlightOnHover
            persistTableHead

        customStyles={customStyles}

            noDataComponent={
              'No Box Labels Found'
            }

          />

        </CCardBody>

      </CCard>


      {/* REPRINT LABEL PREVIEW */}

      <CModal
        visible={showLabel}
        onClose={() => setShowLabel(false)}
        alignment="center"
        size="lg"
        backdrop="static"
      >

        <CModalHeader>

          <CModalTitle className="fw-bold">
            <FaPrint className="me-2" />
            Box Label Preview
          </CModalTitle>

        </CModalHeader>


        <CModalBody>

          {selectedLabel && (

            <div
              className="blgr-print-area"
              id="blgr-print-area"
            >

              {/* HEADER */}

              <div className="blgr-label-heading">

                <div className="blgr-logo-container">

                  <img
                    src={CompanyLogo}
                    alt="FORVIA Faurecia"
                    className="blgr-company-logo"
                  />

                </div>


                <span className="blgr-label-heading-text">
                  BOX LABEL
                </span>


                <div />

              </div>


              {/* DETAILS + QR */}

              <div className="blgr-label-layout">

                <div className="blgr-label-details">

                  <div>
                    <b>LABEL ID</b>
                    <span>
                      {selectedLabel.labelCode}
                    </span>
                  </div>


                  <div>
                    <b>PART NUMBER</b>
                    <span>
                      {selectedLabel.partNumber}
                    </span>
                  </div>


                  <div>
                    <b>PART NAME</b>
                    <span>
                      {selectedLabel.partName}
                    </span>
                  </div>


                  <div>
                    <b>BOX NAME</b>
                    <span>
                      {selectedLabel.boxName}
                    </span>
                  </div>


                  <div>
                    <b>STUFF QUANTITY</b>
                    <span>
                      {selectedLabel.stuffQuantity}
                    </span>
                  </div>

                </div>


                {/* QR CODE */}

                <div className="blgr-label-qr">

                  <QRCodeSVG
                    value={
                      selectedLabel.qrPayload ||
                      selectedLabel.labelCode ||
                      ''
                    }
                    size={150}
                    level="M"
                    includeMargin
                  />

                </div>

              </div>

            </div>

          )}

        </CModalBody>


        {/* FOOTER BUTTONS */}

        <CModalFooter className="blgr-modal-footer">

          <CButton
            className="blgr-save-pdf-btn"
            onClick={handlePrint}
            disabled={!selectedLabel}
          >
            <FaDownload className="me-2" />
            Save as PDF
          </CButton>


          <CButton
            className="blgr-print-btn"
            onClick={handlePrint}
            disabled={!selectedLabel}
          >
            <FaPrint className="me-2" />
            Print
          </CButton>


          <CButton
            className="blgr-cancel-btn"
            onClick={() => setShowLabel(false)}
          >
            <FaTimes className="me-2" />
            Close
          </CButton>

        </CModalFooter>

      </CModal>

    </div>

  );

};


export default BoxLabelReport;
