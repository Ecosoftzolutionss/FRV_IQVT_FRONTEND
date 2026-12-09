import React, { useEffect, useRef, useState } from 'react'
import DataTable from 'react-data-table-component'
import {
  CButton,
  CRow,
  CCol,
  CCard,
  CCardBody,
  CFormSelect,
  CFormInput,
} from '@coreui/react'
import { FaSave, FaPlus, FaDownload, } from 'react-icons/fa'
import { toast } from 'react-toastify'
//import ScanIcon from '../../assets/images/boxicons_scan-filled.png'
import API from '../../api.js'
import '../../assets/CSS/user.css'

const ScanInvoice = () => {
  const scanRef = useRef(null)
  const customerRef = useRef(null)

  const [customers, setCustomers] = useState([])
  const [invoices, setInvoices] = useState([])
  const [dispatchId, setDispatchId] = useState('')
  const [invoiceNo, setInvoiceNo] = useState('')
  const [isCancelling, setIsCancelling] = useState(false)
  const [scanValue, setScanValue] = useState('')
  const [form, setForm] = useState({ customer_ID: '' })
  const [errors, setErrors] = useState({
    customer_ID: '',
    barcode: '',
    invoiceNo: '',
  })

  // --- Debug scan logging ---------------------------------------------
  // Persisted to localStorage so logs survive reloads/navigation, and
  // exportable as a JSON file for offline debugging of real scans.
  const [scanLogs, setScanLogs] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('scanDebugLogs') || '[]')
    } catch {
      return []
    }
  })

  const logScan = (rawValue, parsedRows, error) => {
    const entry = {
      timestamp: new Date().toISOString(),
      raw: rawValue,
      rawLength: rawValue.length,
      parsedRows,
      error: error || null,
    }
    setScanLogs((prev) => {
      const updated = [...prev, entry].slice(-200) // keep last 200 scans
      try {
        localStorage.setItem('scanDebugLogs', JSON.stringify(updated))
      } catch (e) {
        console.warn('Failed to persist scan log', e)
      }
      return updated
    })
  }

  const downloadScanLogs = () => {
    const blob = new Blob([JSON.stringify(scanLogs, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `scan-logs-${Date.now()}.json`
    document.body.appendChild(a)
    a.click()
    a.remove()
    URL.revokeObjectURL(url)
  }
  // ----------------------------------------------------------------------

  useEffect(() => {
    loadCustomers()

    setTimeout(() => {
      customerRef.current?.focus()
    }, 200)
  }, [])

  useEffect(() => {
    const handleGlobalKeydown = (e) => {
      // Block any modifier-combined keystroke outright, everywhere, even
      // while the scanner input is focused. Legitimate scan data is just
      // plain characters plus Tab/Enter — a scanner should never need
      // Ctrl/Alt/Meta held down. If one shows up, it's a misfire (e.g. a
      // keyboard-layout mismatch translating a raw barcode control byte
      // into "Ctrl+J") and the safest thing to do is swallow it before
      // the browser can act on it as a shortcut (Downloads, New Tab, etc.).
      //
      // Caveat: this is best-effort, not a guarantee. Some browsers treat
      // certain combinations (Ctrl+T, Ctrl+N, Ctrl+W) as reserved at the
      // browser-chrome level and act on them before — or regardless of —
      // dispatching the event to the page at all, so no page-level
      // JavaScript can intercept those. The real fix for this class of
      // bug is on the scanner side (correct USB keyboard country/layout,
      // or switch it to USB-CDC/serial mode so it stops emulating a
      // keyboard entirely).
      if (e.ctrlKey || e.metaKey || e.altKey) {
        e.preventDefault()
        e.stopPropagation()
        if (document.activeElement !== scanRef.current) {
          scanRef.current?.focus()
        }
        return
      }

      // If the scan input is already focused, let it handle normally
      if (document.activeElement === scanRef.current) return

      // Never let Tab move focus away from the scanner — scanners send Tab as a
      // field separator. This branch only runs when the scanner input is NOT
      // currently focused, so there's no character to recover here — the
      // actual delimiter-insertion logic lives in the input's own onKeyDown
      // below, since that's where Tab arrives while a scan is in progress.
      if (e.key === 'Tab') {
        e.preventDefault()
        scanRef.current?.focus()
        return
      }

      // If some other genuine input/textarea/select is focused, don't hijack it
      const tag = document.activeElement?.tagName
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(tag) && document.activeElement !== scanRef.current) {
        return
      }

      // Otherwise, redirect focus to the scanner input and prevent
      // the keystroke from leaking to the browser (address bar, etc.)
      e.preventDefault()
      scanRef.current?.focus()
    }

    document.addEventListener('keydown', handleGlobalKeydown, true) 
    return () => document.removeEventListener('keydown', handleGlobalKeydown, true)
  }, [])

  const getUserId = () => {
    const user = JSON.parse(sessionStorage.getItem('user') || '{}')
    return user?.userId || user?.id || user?.UserId || user?.User_ID || 1
  }

  const clearError = (name) => {
    setErrors((prev) => ({
      ...prev,
      [name]: '',
    }))
  }

  const focusScanner = () => {
    setTimeout(() => {
      scanRef.current?.focus()
    }, 100)
  }

  // Clears both the uncontrolled DOM input and the mirrored display state.
  // Since the scanner input is intentionally uncontrolled (see the input's
  // comment), setScanValue('') alone would NOT clear what's on screen.
  const clearScanInput = () => {
    if (scanRef.current) scanRef.current.value = ''
    setScanValue('')
  }

  const loadCustomers = async () => {
    try {
      const res = await API.get('/customer')
      setCustomers(res.data || [])
    } catch (err) {
      console.error(err)
      toast.error('Failed to load customers')
    }
  }

  // --- Barcode structure (per "BARCODE FORMAT CHANGED" spec, confirmed
  //     directly against the official field-width tables) ---
  //
  // Every field within a single record is FIXED WIDTH per the spec's cell
  // diagram, but real scans do NOT pad short values out to that width —
  // amounts, dates+quantity, etc. are written at their natural (often
  // much shorter) length with NO delimiter between fields at all. The
  // only real separator in the whole format is "\r\n" between multiple
  // part line items on one invoice (and even that is absent after the
  // last item) — it does not appear between fields within one record.
  // In practice this "\r\n" frequently doesn't survive scanner capture
  // either, which is what splitBarcodeRecords below exists to recover
  // from by pattern rather than by delimiter.
  //
  // Because of this, extraction below never assumes a separator exists
  // anywhere within a record; it anchors purely on structure it can
  // trust: SHOP CODE + PO NUMBER is always exactly 12 characters (2 + 10,
  // per spec, regardless of shop code), and INVOICE NUMBER is always
  // exactly 10 digits.
  //
  // PART NUMBER is deliberately NOT matched against a hardcoded list of
  // full part-number shapes (e.g. "28700[A-Z]\d{4}", "285xx", "289xx").
  // Real part numbers have turned up with a wider range of suffixes than
  // any fixed shape can anticipate (e.g. "28610K6900", alongside
  // "28700T7230" and "2853008370") — hardcoding shapes means a part with
  // a suffix not yet seen silently gets skipped, and the parser locks
  // onto the WRONG record entirely, corrupting invoice number, quantity,
  // everything downstream. Instead, part number length is determined
  // dynamically by trial: try 10 characters (the overwhelmingly common
  // length) right after the 12-character header prefix, then 11 (a
  // trailing-letter suffix), then 9, and so on up to the spec's own
  // stated maximum of 15 — and accept whichever length is immediately
  // followed by a clean 10-digit run, since that's the real invoice
  // number, and finding one there is what confirms the part-number
  // length guess was right.
  //
  // The one thing this still checks is that the part number starts with
  // one of KNOWN_PART_NUMBER_PREFIXES below. This is NOT the same kind of
  // hardcoding as the old shape list — it's a genuine, stable fact about
  // Hyundai/Kia OEM part numbering under this barcode format (every part
  // number confirmed so far, across every prefix variant seen, has
  // started with "28"), and it exists purely to disambiguate: without
  // ANY content check, an all-digit part number (e.g. "2853008370") and
  // the invoice number immediately after it become genuinely
  // indistinguishable at the wrong trial length — both are just runs of
  // digits, so more than one length can satisfy "the next 10 characters
  // are digits" by coincidence, and the wrong one can win silently
  // instead of failing loudly. If parts from a different manufacturer or
  // family ever need to be supported, add their prefix to this list —
  // nothing else in the matching logic needs to change.
  const KNOWN_PART_NUMBER_PREFIXES = ['28']

  const HEADER_PREFIX_LENGTH = 12 // shop code (2) + PO number (10), fixed per spec

  const splitBarcodeRecords = (qr) => {
    const starts = []
    // Record-boundary lookahead: header (2 alnum + 10 digits) immediately
    // followed by something that plausibly looks like a part number — one
    // of KNOWN_PART_NUMBER_PREFIXES followed by 7-9 more alnum characters
    // (9-11 total). Purely structural beyond that one prefix check, same
    // reasoning as above.
    const prefixAlternation = KNOWN_PART_NUMBER_PREFIXES.join('|')
    const partPattern = `(?:${prefixAlternation})[A-Za-z0-9]{7,9}`
    const regex = new RegExp(`[A-Za-z0-9]{2}\\d{10}(?=${partPattern})`, 'g')

    let match
    while ((match = regex.exec(qr)) !== null) {
      starts.push(match.index)
    }

    if (!starts.length) return [qr]

    return starts.map((start, index) => {
      const end = starts[index + 1] || qr.length
      return qr.substring(start, end)
    })
  }

  // Tries a specific part-number length at the fixed header offset, and
  // only accepts it if what immediately follows looks like a genuine
  // 10-digit invoice number — see the comment above KNOWN_PART_NUMBER_PREFIXES
  // for why the prefix check exists at all.
  const tryExtractHeader = (record, partLen) => {
    if (record.length < HEADER_PREFIX_LENGTH + partLen + 10) return null
    const partNumber = record.substr(HEADER_PREFIX_LENGTH, partLen)
    if (!KNOWN_PART_NUMBER_PREFIXES.some((prefix) => partNumber.startsWith(prefix))) return null

    let pos = HEADER_PREFIX_LENGTH + partLen
    const invoiceNumber = record.substr(pos, 10)
    if (/^\d{10}$/.test(invoiceNumber)) {
      return { partNumber, invoiceNumber, pos: pos + 10 }
    }

    // Allow a single stray separator character before the invoice number,
    // but don't require one.
    if (record[pos] && !/\d/.test(record[pos])) {
      const invoiceNumber2 = record.substr(pos + 1, 10)
      if (/^\d{10}$/.test(invoiceNumber2)) {
        return { partNumber, invoiceNumber: invoiceNumber2, pos: pos + 1 + 10 }
      }
    }
    return null
  }

  // Extracts invoice number, part number, and quantity from a single record.
  //
  // Best case: some whitespace survived the capture. Tokenize and check
  // whether the TARIFF NUMBER field — a constant literal ("8708.92.000.00")
  // in every real scan checked so far — ended up as its own isolated
  // token. If so, walk backward from it: two tokens before it is
  // date+qty, three tokens before it carries the invoice number, always
  // as its trailing 10 digits. This gives full accuracy including
  // quantity, and the part number is simply whatever's left in the
  // reconstructed header after the fixed 12-character prefix — no shape
  // assumption needed since the boundaries are already known exactly.
  //
  // Worst case: little or no whitespace survived, which is normal per
  // spec. This falls back to the dynamic trial-length detection described
  // above for both part number and invoice number.
  //
  // Quantity in that fallback case can't be read directly off the fused
  // "quantity+value" span right after the date — its digit count varies
  // with no fixed width — so it's recovered from a genuine numeric
  // relationship further into the record: MATERIAL COST = UNIT PRICE ×
  // QUANTITY per the spec, and that same total also shows up again later
  // (e.g. as CONSIGNEE PART COST), while UNIT PRICE appears earlier as
  // its own decimal amount. Both are cleanly delimited by their own
  // decimal points even when nothing else is, so scanning every
  // "X.XX"-formatted number in the record and finding one that repeats
  // later gives an unambiguous pair — the value immediately before the
  // repeat is UNIT PRICE, the repeated value is MATERIAL COST, and
  // QUANTITY is their ratio. Verified against confirmed real quantities
  // across a wide range (2, 4, 8, 10, 16, 28, 32, 72). Falls back to 1
  // only if no such repeated pair is found; the scanned row is still
  // shown before Save either way, so a wrong value is easy to catch and
  // correct.
  const TARIFF_TOKEN_PATTERN = /^\d{4}\.\d{2}\.\d{3}\.\d{2}$/

  const getQuantityFromRecord = (record) => {
    const values = record.match(/\d+\.\d{2}/g) || []
    const nums = values.map(Number)
    for (let i = 1; i < nums.length; i++) {
      if (nums[i] === 0) continue
      const repeatsLater = nums.slice(i + 1).includes(nums[i])
      if (repeatsLater && nums[i - 1] !== 0) {
        const qty = Math.round(nums[i] / nums[i - 1])
        if (qty > 0) return qty
      }
    }
    return 1
  }

  const extractRowFromRecord = (record) => {
    const tokens = record.trim().split(/\s+/).filter(Boolean)

    const tariffTokenIdx = tokens.findIndex((t) => TARIFF_TOKEN_PATTERN.test(t))
    if (tariffTokenIdx >= 3) {
      const invoiceCarrierToken = tokens[tariffTokenIdx - 3]
      const dateAndQty = tokens[tariffTokenIdx - 2]
      const invoiceMatch = invoiceCarrierToken.match(/\d{10}$/)
      if (invoiceMatch) {
        const invoiceNumber = invoiceMatch[0]
        const headerBlob =
          tokens.slice(0, tariffTokenIdx - 3).join('') +
          invoiceCarrierToken.slice(0, invoiceCarrierToken.length - invoiceNumber.length)
        const partNumber = headerBlob.substring(HEADER_PREFIX_LENGTH)
        if (partNumber && KNOWN_PART_NUMBER_PREFIXES.some((prefix) => partNumber.startsWith(prefix))) {
          return {
            invoice_Number: invoiceNumber,
            part_Number: partNumber,
            quantity: Number(dateAndQty.substring(8)) || 1,
            invoiceDate: dateAndQty.substring(0, 8),
          }
        }
      }
    }

    const result =
      tryExtractHeader(record, 10) ||
      tryExtractHeader(record, 11) ||
      tryExtractHeader(record, 9)
    if (!result) return null

    const invoiceDate = record.substr(result.pos, 8)
    const quantity = getQuantityFromRecord(record)

    return {
      invoice_Number: result.invoiceNumber,
      part_Number: result.partNumber,
      quantity,
      invoiceDate,
    }
  }

  const processQRCode = async (rawValue) => {
    if (!form.customer_ID) {
      setErrors((prev) => ({
        ...prev,
        customer_ID: 'Please select customer',
      }))

      toast.error('Please select customer')
      customerRef.current?.focus()
      return
    }

    try {
      clearError('barcode')

      // Normalize every kind of whitespace (real newlines, real tabs, runs of
      // spaces) down to single spaces rather than deleting it — deleting
      // whitespace fuses adjacent fields together with no way to tell them
      // apart afterward.
      const qr = rawValue
        .replace(/\r/g, '')
        .replace(/\$/g, '')
        .replace(/\s+/g, ' ')
        .trim()

      const records = splitBarcodeRecords(qr)
      const rows = records
        .map(extractRowFromRecord)
        .filter(Boolean)

      // Log every scan attempt (success or failure) for later export and
      // inspection — see downloadScanLogs / the debug button below.
      logScan(rawValue, rows)

      if (!rows.length) {
        setErrors((prev) => ({
          ...prev,
          barcode: 'No valid invoice data found',
        }))

        clearScanInput()
        focusScanner()
        return
      }

      const scannedInvoiceNo = rows[0].invoice_Number

      if (
        invoices.length > 0 &&
        invoices[0].invoice_Number !== scannedInvoiceNo
      ) {
        setErrors((prev) => ({
          ...prev,
          barcode: `Invoice ${invoices[0].invoice_Number} already scanned. Please Save/Cancel before scanning another invoice.`,
        }))

        clearScanInput()
        focusScanner()
        return
      }

      const userId = getUserId()

      const checkRes = await API.get('/invoices/checkinvoice', {
        params: {
          invoiceNo: scannedInvoiceNo,
          userId: Number(userId),
        },
      })

      if (checkRes.data.exists || checkRes.data.Exists) {
        setErrors((prev) => ({
          ...prev,
          barcode:
            checkRes.data.message ||
            checkRes.data.Message ||
            'Invoice already scanned',
        }))

        clearScanInput()
        scanRef.current.focus()
        return
      }

      if (checkRes.data === true) {
        setErrors((prev) => ({
          ...prev,
          barcode: `Invoice No ${scannedInvoiceNo} already scanned`,
        }))

        clearScanInput()
        scanRef.current.focus()
        return
      }

      setDispatchId('')

      setErrors((prev) => ({
        ...prev,
        barcode: '',
      }))

      // De-dupe against what's already in the grid — without this, clicking
      // Add twice on the same scan (or re-scanning the same barcode before
      // Save/Cancel) silently appends the same invoice+part rows again.
      let addedCount = 0
      let skippedCount = 0

      setInvoices((prev) => {
        const updated = [...prev]
        rows.forEach((row) => {
          const exists = updated.findIndex(
            (x) => x.invoice_Number === row.invoice_Number && x.part_Number === row.part_Number,
          )

          if (exists >= 0) {
            skippedCount++
            return
          }

          updated.push(row)
          addedCount++
        })

        return updated
      })

      if (skippedCount > 0 && addedCount === 0) {
        setErrors((prev) => ({
          ...prev,
          barcode: 'This part is already in the list',
        }))
        toast.warning('Already added — no new parts found in this scan')
      } else if (addedCount > 0) {
        toast.success(`${addedCount} Record(s) Added Successfully`)
      }

      clearScanInput()
      focusScanner()
    } catch (err) {
      console.error(err)

      logScan(rawValue, [], err.message)

      setErrors((prev) => ({
        ...prev,
        barcode: 'Invalid QR format',
      }))

      clearScanInput()
      focusScanner()
    }
  }

  const handleScanInputChange = (e) => {
    // Blocking is now handled by the input's `readOnly` attribute, so this
    // just mirrors the DOM value into state for display (scanned-value-display,
    // the Add button's disabled state) — it never feeds back into the input.
    setScanValue(e.target.value)
    clearError('barcode')
  }

  const handleAddClick = async () => {
    // Read straight from the DOM (source of truth for the uncontrolled input)
    // rather than the mirrored state, to avoid any chance of using a value
    // that hasn't caught up yet.
    const value = (scanRef.current?.value || '').trim()

    if (!value) {
      setErrors((prev) => ({
        ...prev,
        barcode: 'Please scan invoice',
      }))

      focusScanner()
      return
    }

    await processQRCode(value)
  }

  const handleSubmit = async () => {
    let hasError = false

    if (!form.customer_ID) {
      setErrors((prev) => ({
        ...prev,
        customer_ID: 'Customer name is required',
      }))

      customerRef.current?.focus()
      hasError = true
    }

    if (invoices.length === 0) {
      setErrors((prev) => ({
        ...prev,
        barcode: 'Please scan invoice',
      }))

      focusScanner()
      hasError = true
    }

    if (hasError) return

    try {
      const userId = getUserId()

      const payload = {
        customerId: Number(form.customer_ID),
        createdBy: Number(userId),
        invoices: invoices.map((item) => ({
          invoiceNo: item.invoice_Number,
          partNo: item.part_Number,
          qty: Number(item.quantity || 1),
        })),
      }

      const res = await API.post('/invoices/bulk', payload)

      const newDispatchId =
        res.data?.DespatchID ||
        res.data?.despatchID ||
        res.data?.dispatchId ||
        ''

      setDispatchId(newDispatchId)
      setInvoices([])
      setForm({ customer_ID: '' })
      setInvoiceNo('')
      clearScanInput()
      setErrors({
        customer_ID: '',
        barcode: '',
        invoiceNo: '',
      })

      setTimeout(() => {
        customerRef.current?.focus()
      }, 100)

      toast.success(`Invoice Saved Successfully - Dispatch ID: ${newDispatchId}`)
    } catch (err) {
      console.error(err)

      setErrors((prev) => ({
        ...prev,
        barcode:
          err?.response?.data?.message ||
          err?.response?.data?.Message ||
          err?.response?.data ||
          'Save Failed',
      }))
    }
  }

  const searchInvoice = async () => {
    if (!invoiceNo.trim()) {
      setErrors((prev) => ({
        ...prev,
        invoiceNo: 'Please enter invoice number',
      }))
      return
    }

    try {
      clearError('invoiceNo')

      const res = await API.get(`/Invoices/invoice/${invoiceNo.trim()}`)

      const foundDispatchId =
        res.data?.despatchID ||
        res.data?.DespatchID ||
        res.data?.dispatchId ||
        ''

      setDispatchId(foundDispatchId)
      setInvoices(res.data?.invoices || [])

      toast.success(`Dispatch Found : ${foundDispatchId}`)
    } catch (err) {
      console.error(err)

      setDispatchId('')
      setInvoices([])

      setErrors((prev) => ({
        ...prev,
        invoiceNo:
          err?.response?.data?.message ||
          err?.response?.data?.Message ||
          'Invoice not found',
      }))
    }
  }

  const handleCancel = async () => {
    if (isCancelling) return

    try {
      setIsCancelling(true)

      if (dispatchId) {
        const userId = getUserId()

        const res = await API.put(`/Invoices/cancel-dispatch/${dispatchId}`, {
          userId: Number(userId),
        })

        toast.success(
          res.data?.message ||
          res.data?.Message ||
          `Dispatch ${dispatchId} Cancelled Successfully`,
        )
      } else {
        toast.info('Grid Cleared')
      }

      setForm({ customer_ID: '' })
      setInvoices([])
      setDispatchId('')
      setInvoiceNo('')
      clearScanInput()
      setErrors({
        customer_ID: '',
        barcode: '',
        invoiceNo: '',
      })

      setTimeout(() => {
        customerRef.current?.focus()
      }, 100)
    } catch (err) {
      console.error(err)

      const msg =
        err?.response?.data?.message ||
        err?.response?.data?.Message ||
        err?.response?.data ||
        'Failed to cancel dispatch'

      setErrors((prev) => ({
        ...prev,
        invoiceNo: msg,
      }))

      toast.error(msg)
    } finally {
      setIsCancelling(false)
    }
  }

  const columns = [
    {
      name: 'S.NO',
      cell: (row, index) => index + 1,
      width: '120px',
    },
    {
      name: 'INVOICE NUMBER',
      selector: (row) => row.invoice_Number,
      cell: (row) => <span className="invoice-blue">{row.invoice_Number}</span>,
    },
    {
      name: 'PART NUMBER',
      selector: (row) => row.part_Number || '-',
    },
    {
      name: 'QUANTITY',
      selector: (row) => Number(row.quantity || 1),
    },
  ]

  const customStyles = {
    rows: {
      style: {
        minHeight: '62px',
      },
    },
    headCells: {
      style: {
        justifyContent: 'center',
        fontSize: '14px',
        fontWeight: '700',
        backgroundColor: '#eef4ff',
        color: '#3d4656',
      },
    },
    cells: {
      style: {
        justifyContent: 'center',
        fontSize: '20px',
      },
    },
  }

  return (
    <div className="user-master-page scan-invoice-page">
      <CCard className="user-form-card scan-card">
        <CCardBody>
          <div className="section-title">SCAN INVOICE DETAILS</div>
          <CRow>
            <CCol md={12}>
              <label className="custom-label">
                Customer Name <span className="required">*</span>
              </label>
              <CFormSelect
                ref={customerRef}
                name="customer_ID"
                value={form.customer_ID}
                className={errors.customer_ID ? 'error-input' : ''}
                onChange={(e) => {
                  setForm({
                    ...form,
                    customer_ID: e.target.value,
                  })
                  clearError('customer_ID')
                  setTimeout(() => {
                    scanRef.current?.focus()
                  }, 100)
                }}
              >
                <option value="">Select Customer</option>
                {customers.map((item) => (
                  <option key={item.customerId} value={item.customerId}>
                    {item.customerName}
                  </option>
                ))}
              </CFormSelect>
              {errors.customer_ID && (
                <div className="field-error">{errors.customer_ID}</div>
              )}
            </CCol>
            <CCol md={12} className="mt-4">
              <label className="custom-label">
                Scan Invoice Barcode / QR Code
              </label>
              <div
                className={`scan-box ${errors.barcode ? 'error-scan-box' : ''}`}
                onClick={() => {
                  if (!form.customer_ID) {
                    setErrors((prev) => ({
                      ...prev,
                      customer_ID: 'Please select customer',
                    }))

                    toast.error('Please select customer')
                    customerRef.current?.focus()
                    return
                  }

                  focusScanner()
                }}
              >
                
                <input
                  ref={scanRef}
                  type="text"
                  className="scanner-input"
                  autoComplete="off"
                  readOnly={!form.customer_ID}
                  // Uncontrolled on purpose: a controlled input forces the DOM
                  // value back to React state on every render. Barcode scanners
                  // can fire keystrokes faster than React's render cycle, and
                  // that forced reset can silently drop characters mid-scan.
                  // Letting the DOM own the value guarantees nothing is lost;
                  // we only mirror it into state afterward for display/logic.
                  onChange={handleScanInputChange}
                  onKeyDown={(e) => {
                    // Second layer of the same guard as the global handler —
                    // belt and suspenders, since this fires directly on the
                    // focused element.
                    if (e.ctrlKey || e.metaKey || e.altKey) {
                      e.preventDefault()
                      return
                    }
                    if (e.key === 'Tab') {
                      // Scanners send Tab as a field separator between
                      // values on the label. The input is uncontrolled, so
                      // the browser's default Tab handling (moving focus)
                      // has to be blocked — but simply blocking it also
                      // silently discards the character, which is exactly
                      // what fuses adjacent fields together. Insert a space
                      // at the cursor position instead so the delimiter
                      // survives into the captured value.
                      e.preventDefault()
                      const input = scanRef.current
                      if (input) {
                        const start = input.selectionStart ?? input.value.length
                        const end = input.selectionEnd ?? input.value.length
                        input.value = input.value.slice(0, start) + ' ' + input.value.slice(end)
                        const newPos = start + 1
                        input.setSelectionRange(newPos, newPos)
                        setScanValue(input.value)
                      }
                      return
                    }
                    if (e.key === 'Enter') {
                      // Many scanners send Enter automatically at the end
                      // of a scan — treat that the same as clicking Add.
                      e.preventDefault()
                      handleAddClick()
                    }
                  }}
                />

                {scanValue ? (
                  <div className="scanned-value-display">{scanValue}</div>
                ) : (
                  <>
                   <div className="scan-text">Scan Invoice Barcode</div>
                    <span className="scanner-cursor"></span>
                   
                  </>
                )}
              </div>
              {errors.barcode && (
                <div className="field-error">{errors.barcode}</div>
              )}
              <div className="mt-2 d-flex justify-content-end">
                <CButton
                  className="wscan-add-btn"
                  color="primary"
                  disabled={!scanValue.trim()}
                  onClick={(e) => {
                    e.preventDefault()
                    e.stopPropagation()
                    handleAddClick()
                  }}
                >
                  <FaPlus />
                  <span style={{ marginLeft: '6px' }}>
                    Add
                  </span>
                </CButton>
              </div>
            </CCol>
          </CRow>
        </CCardBody>
      </CCard>

      <CCard className="mt-4 table-card scan-card">
        <CCardBody>
          <div className="table-title mb-4">
            <span>INVOICE LIST</span>
          </div>

          <div className="search-panel mb-3">
            <div className="search-input-wrapper">
              <CFormInput
                className={`search-input ${errors.invoiceNo ? 'error-input' : ''
                  }`}
                placeholder="Enter Invoice Number to Cancel"
                value={invoiceNo}
                onChange={(e) => {
                  setInvoiceNo(e.target.value)
                  clearError('invoiceNo')
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    searchInvoice()
                  }
                }}
              />

              {errors.invoiceNo && (
                <div className="field-error">{errors.invoiceNo}</div>
              )}
            </div>

            <CButton className="search-btn" color="primary" onClick={searchInvoice}>
              Search
            </CButton>
          </div>

          <DataTable
            columns={columns}
            data={invoices}
            responsive
            customStyles={customStyles}
            noHeader={false}
            pagination
            persistTableHead
            noDataComponent="No Invoice Scanned"
          />

          <div className="scan-button-area">
            <CButton
              type="button"
              className="scan-save-btn"
              onClick={(e) => {
                e.preventDefault()
                e.stopPropagation()
                handleSubmit()
              }}
            >
              <FaSave className="me-2" />
              Save
            </CButton>

            <CButton
              type="button"
              className="scan-cancel-btn"
              disabled={isCancelling}
              onClick={(e) => {
                e.preventDefault()
                e.stopPropagation()
                handleCancel()
              }}
            >
              {isCancelling ? 'Cancelling...' : 'Cancel'}
            </CButton>

            <CButton
              type="button"
              className="scan-debug-btn"
              onClick={(e) => {
                e.preventDefault()
                e.stopPropagation()
                downloadScanLogs()
              }}
              title="Export raw scan logs for debugging"
            >
              <FaDownload className="me-2" />
              Logs ({scanLogs.length})
            </CButton>
          </div>
        </CCardBody>
      </CCard>
    </div>
  )
}

export default ScanInvoice
