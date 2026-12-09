import React, { useEffect, useRef, useState } from 'react'
import DataTable from 'react-data-table-component'
import CreatableSelect from 'react-select/creatable'
import {
  CButton,
  CFormInput,
  CRow,
  CCol,
  CCard,
  CCardBody,
  CModal,
  CModalHeader,
  CModalTitle,
  CModalBody,
  CModalFooter,
} from '@coreui/react'
import { FaEdit, FaTrash, FaSave } from 'react-icons/fa'
import { toast } from 'react-toastify'
import API from '../../api.js'
import usePrivilege from '../hooks/usePrivilege.js'
import '../../assets/CSS/partmaster.css'

const creatableSelectStyles = {
  control: (base, state) => ({
    ...base,
    minHeight: 42,
    height: 42,
    borderRadius: 7,
    borderColor: state.isFocused ? '#2456d6' : '#cfd6e4',
    boxShadow: state.isFocused ? '0 0 0 1px #2456d6' : 'none',
    '&:hover': { borderColor: '#2456d6' },
    fontSize: 12,
  }),
  valueContainer: (base) => ({ ...base, padding: '0 11px' }),
  input: (base) => ({ ...base, margin: 0, padding: 0 }),
  indicatorsContainer: (base) => ({ ...base, height: 40 }),
  menu: (base) => ({ ...base, zIndex: 9999, fontSize: 12 }),
  menuPortal: (base) => ({ ...base, zIndex: 9999 }),
  option: (base, state) => ({
    ...base,
    backgroundColor: state.isFocused ? '#deebff' : '#fff',
    color: '#263238',
    cursor: 'pointer',
  }),
  placeholder: (base) => ({ ...base, color: '#6c757d' }),
  singleValue: (base) => ({ ...base, color: '#30394b' }),
}

const initialForm = {
  partNumber: '',
  partName: '',
  partType: null,
  description: '',
  uom: null,
  barcodeType: 'TYPE1',
}

const barcodeTypeOptions = ['TYPE1', 'TYPE2']

const PartMaster = () => {
  const [parts, setParts] = useState([])
  const [partTypes, setPartTypes] = useState([])
  const [uoms, setUoms] = useState([])
  const [form, setForm] = useState(initialForm)
  const [errors, setErrors] = useState({})
  const [search, setSearch] = useState('')
  const [editId, setEditId] = useState(null)
  const [showDeleteModal, setShowDeleteModal] = useState(false)
  const [deletePart, setDeletePart] = useState(null)
  const [saving, setSaving] = useState(false)
  const partNumberRef = useRef(null)

// Part Number: letters, numbers and hyphen only (no spaces).
const sanitizePartNumber = (value) => value.replace(/[^a-zA-Z0-9-]/g, '')

// Part Name: letters, numbers, spaces, underscore and hyphen.
const sanitizePartName = (value) => value.replace(/[^a-zA-Z0-9 _-]/g, '')

// Part Type, Description and UOM: letters, numbers, spaces and hyphen.
const sanitizeText = (value) => value.replace(/[^a-zA-Z0-9 -]/g, '')

  const { privileges: userPrivileges = [] } = usePrivilege()
  const privilege = userPrivileges.find((p) => p.menuName === 'Part Master') || {}

  useEffect(() => {
    loadParts()
    loadDropdownValues()
    const focusTimer = setTimeout(() => partNumberRef.current?.focus(), 200)
    return () => clearTimeout(focusTimer)
  }, [])

  const loadParts = async () => {
    try {
      const res = await API.get('/part')
      setParts(Array.isArray(res.data) ? res.data : [])
    } catch (err) {
      toast.error('Failed to load Parts')
    }
  }

  // These values are read from the dedicated master tables through the Part API.
  // Newly typed values are inserted into those tables by POST /part or PUT /part/{id}.
  const loadDropdownValues = async () => {
    try {
      const res = await API.get('/part/dropdown-values')
      setPartTypes(res.data?.partTypes || [])
      setUoms(res.data?.uoms || [])
    } catch (err) {
      // Dropdown lists are supplementary. The user can still type a new value.
      console.error('Failed to load Part Type/UOM values', err)
    }
  }

  const updateField = (name, value) => {
    setForm((prev) => ({ ...prev, [name]: value }))
    setErrors((prev) => ({ ...prev, [name]: '' }))
  }

   const validate = () => {
    const nextErrors = {}

    const allowedPartNumber = /^[A-Za-z0-9-]+$/
    const allowedPartName = /^[A-Za-z0-9 _-]+$/
    const allowedText = /^[A-Za-z0-9 -]+$/

    if (!form.partNumber.trim()) {
      nextErrors.partNumber = 'Part Number is required'
    } else if (!allowedPartNumber.test(form.partNumber.trim())) {
      nextErrors.partNumber =
        'Only letters, numbers and hyphen (-) are allowed'
    }

    if (!form.partName.trim()) {
      nextErrors.partName = 'Part Name is required'
    } else if (!allowedPartName.test(form.partName.trim())) {
      nextErrors.partName =
        'Only letters, numbers, spaces, underscore (_) and hyphen (-) are allowed'
    }

    if (!form.partType?.value?.trim()) {
      nextErrors.partType = 'Part Type is required'
    } else if (!allowedText.test(form.partType.value.trim())) {
      nextErrors.partType =
        'Only letters, numbers, spaces and hyphen (-) are allowed'
    }

    if (form.description.trim() && !allowedText.test(form.description.trim())) {
      nextErrors.description =
        'Only letters, numbers, spaces and hyphen (-) are allowed'
    }

    if (!form.uom?.value?.trim()) {
      nextErrors.uom = 'UOM is required'
    } else if (!allowedText.test(form.uom.value.trim())) {
      nextErrors.uom =
        'Only letters, numbers, spaces and hyphen (-) are allowed'
    }

    if (!barcodeTypeOptions.includes(form.barcodeType)) {
      nextErrors.barcodeType = 'Barcode Type is required'
    }

    const duplicateNumber = parts.some(
      (item) =>
        (item.partNumber || '').trim().toLowerCase() ===
          form.partNumber.trim().toLowerCase() &&
        item.partId !== editId,
    )

    if (duplicateNumber) {
      nextErrors.partNumber = 'Part Number already exists'
    }

    setErrors(nextErrors)
    return Object.keys(nextErrors).length === 0
  }

  const resetForm = () => {
    setForm(initialForm)
    setErrors({})
    setEditId(null)
    setTimeout(() => partNumberRef.current?.focus(), 100)
  }

  const handleSubmit = async () => {
    if (!validate() || saving) return

    const payload = {
      partNumber: form.partNumber.trim().toUpperCase(),
      partName: form.partName.trim(),
      partTypeName: form.partType.value.trim(),
      description: form.description.trim(),
      uomName: form.uom.value.trim(),
      barcodeType: form.barcodeType,
    }

    try {
      setSaving(true)
      if (editId) {
        await API.put(`/part/${editId}`, payload)
        toast.success('Part Updated Successfully')
      } else {
        await API.post('/part', payload)
        toast.success('Part Saved Successfully')
      }

      resetForm()
      await Promise.all([loadParts(), loadDropdownValues()])
    } catch (err) {
      const message = err?.response?.data
      toast.error(typeof message === 'string' ? message : 'Part save failed')
    } finally {
      setSaving(false)
    }
  }

  const handleEdit = (row) => {
    setEditId(row.partId)
    setForm({
      partNumber: row.partNumber || '',
      partName: row.partName || '',
      partType: row.partTypeName
        ? { label: row.partTypeName, value: row.partTypeName }
        : null,
      description: row.description || '',
      uom: row.uomName ? { label: row.uomName, value: row.uomName } : null,
      barcodeType: row.barcodeType || 'TYPE1',
    })
    setErrors({})
    window.scrollTo({ top: 0, behavior: 'smooth' })
    setTimeout(() => partNumberRef.current?.focus(), 100)
  }


const handleDelete = async () => {
  if (!deletePart) return

  try {
    await API.delete(`/part/${deletePart.partId}`)

    toast.success('Part Deleted Successfully')

    // Remove deleted part from table
    setParts((prev) =>
      prev.filter((x) => x.partId !== deletePart.partId)
    )

    // Clear form if the deleted part is currently being edited
    if (editId === deletePart.partId) {
      setForm({
        partNumber: '',
        partName: '',
        partType: null,
        description: '',
        uom: null,
        barcodeType: 'TYPE1',
      })

      setErrors({})
      setEditId(null)

      // Focus Part Number input
      setTimeout(() => {
        partNumberRef.current?.focus()
      }, 100)
    }

  } catch (err) {
    const message = err?.response?.data

    toast.error(
      typeof message === 'string'
        ? message
        : 'Part delete failed'
    )
  } finally {
    setShowDeleteModal(false)
    setDeletePart(null)
  }
}


  const filteredParts = parts.filter((item) => {
    const term = search.toLowerCase()
    return (
      (item.partNumber || '').toLowerCase().includes(term) ||
      (item.partName || '').toLowerCase().includes(term) ||
      (item.partTypeName || '').toLowerCase().includes(term) ||
      (item.description || '').toLowerCase().includes(term) ||
      (item.uomName || '').toLowerCase().includes(term) ||
      (item.barcodeType || '').toLowerCase().includes(term)
    )
  })

  const columns = [
    {
      name: 'S.NO',
      width: '75px',
      center: true,
      cell: (row, index) => index + 1,
    },
    { name: 'PART NUMBER', selector: (row) => row.partNumber, sortable: true, minWidth: '145px' },
    { name: 'PART NAME', selector: (row) => row.partName, sortable: true, minWidth: '150px' },
    { name: 'PART TYPE', selector: (row) => row.partTypeName, sortable: true, minWidth: '145px' },
    {
      name: 'DESCRIPTION',
      selector: (row) => row.description || '-',
      sortable: true,
      wrap: true,
      minWidth: '190px',
    },
    { name: 'UOM', selector: (row) => row.uomName, sortable: true, center: true, width: '100px' },
    { name: 'BARCODE TYPE', selector: (row) => row.barcodeType, sortable: true, center: true, minWidth: '130px' },
    {
      name: 'ACTIONS',
      center: true,
      width: '125px',
      cell: (row) => (
        <div className="part-action-wrapper">
          {privilege?.canEdit && (
            <button
              type="button"
              className="part-action-btn part-edit-btn"
              title="Edit"
              onClick={() => handleEdit(row)}
            >
              <FaEdit />
            </button>
          )}
          {privilege?.canDelete && (
            <button
              type="button"
              className="part-action-btn part-delete-btn"
              title="Delete"
              onClick={() => {
                setDeletePart(row)
                setShowDeleteModal(true)
              }}
            >
              <FaTrash />
            </button>
          )}
        </div>
      ),
    },
  ]

const customStyles = {
  rows: {
    style: {
      minHeight: '42px',
    },
  },
  headCells: {
    style: {
      justifyContent: 'center',
      fontSize: '14px',
      fontWeight: '700',
      color: '#23395d',
    },
  },
  cells: {
    style: {
      justifyContent: 'center',
      fontSize: '14px',
      fontWeight: '500',
      color: '#1f2937',
    },
  },
}
  return (
    <div className="part-master-page">
      <CCard className="part-form-card">
        <CCardBody>
          <div className="part-section-title">PART DETAILS</div>

          <CRow className="g-3">
            <CCol md={3}>
              <label className="part-label">
                Part Number <span className="part-required">*</span>
              </label>
              <CFormInput
                ref={partNumberRef}
                value={form.partNumber}
                placeholder="Enter Part Number"
                maxLength={50}
                className={errors.partNumber ? 'part-error-input' : ''}
                onChange={(e) =>
  updateField(
    'partNumber',
    sanitizePartNumber(e.target.value).toUpperCase()
  )
}
              />
              {errors.partNumber && <div className="part-field-error">{errors.partNumber}</div>}
            </CCol>

            <CCol md={3}>
              <label className="part-label">
                Part Name <span className="part-required">*</span>
              </label>
              <CFormInput
                value={form.partName}
                placeholder="Enter Part Name"
                maxLength={150}
                className={errors.partName ? 'part-error-input' : ''}
                onChange={(e) =>
  updateField('partName', sanitizePartName(e.target.value))
}
              />
              {errors.partName && <div className="part-field-error">{errors.partName}</div>}
            </CCol>

         {/* PART TYPE */}
<CCol md={3}>
  <label className="part-label">
    Part Type <span className="part-required">*</span>
  </label>

  <CreatableSelect
    classNamePrefix="part-select"
    className={errors.partType ? 'part-select-error' : ''}
    isClearable
    isSearchable
    placeholder="Select or Type Part Type"
    options={partTypes.map((item) => ({
      label: item.partTypeName,
      value: item.partTypeName,
    }))}
    value={form.partType}
    onInputChange={(inputValue, actionMeta) => {
      if (actionMeta.action === 'input-change') {
        return sanitizeText(inputValue)
      }
      return inputValue
    }}
    onChange={(selected) => {
      if (!selected) {
        updateField('partType', null)
        return
      }

      const value = sanitizeText(selected.value).trim()

      updateField('partType', {
        label: value,
        value,
      })
    }}
    onCreateOption={(inputValue) => {
      const value = sanitizeText(inputValue).trim()

      if (value) {
        updateField('partType', {
          label: value,
          value,
        })
      }
    }}
    formatCreateLabel={(inputValue) =>
      `Add "${sanitizeText(inputValue)}"`
    }
    isValidNewOption={(inputValue, _value, options) => {
      const value = sanitizeText(inputValue).trim().toLowerCase()

      return Boolean(
        value &&
          !options.some(
            (option) => option.value.toLowerCase() === value,
          ),
      )
    }}
    styles={creatableSelectStyles}
    menuPortalTarget={document.body}
  />

  {errors.partType && (
    <div className="part-field-error">{errors.partType}</div>
  )}
</CCol>

{/* DESCRIPTION */}
<CCol md={3}>
  <label className="part-label">Description</label>

  <CFormInput
    value={form.description}
    placeholder="Enter Description"
    maxLength={500}
    className={errors.description ? 'part-error-input' : ''}
    onChange={(e) =>
      updateField(
        'description',
        sanitizeText(e.target.value),
      )
    }
  />
  {errors.description && (
  <div className="part-field-error">
    {errors.description}
  </div>
)}
</CCol>

{/* UOM */}
<CCol md={3}>
  <label className="part-label">
    UOM <span className="part-required">*</span>
  </label>

  <CreatableSelect
    classNamePrefix="part-select"
    className={errors.uom ? 'part-select-error' : ''}
    isClearable
    isSearchable
    placeholder="Select or Type UOM"
    options={uoms.map((item) => ({
      label: item.uomName,
      value: item.uomName,
    }))}
    value={form.uom}
    onInputChange={(inputValue, actionMeta) => {
      if (actionMeta.action === 'input-change') {
        return sanitizeText(inputValue).toUpperCase()
      }
      return inputValue
    }}
    onChange={(selected) => {
      if (!selected) {
        updateField('uom', null)
        return
      }

      const value = sanitizeText(selected.value)
        .trim()
        .toUpperCase()

      updateField('uom', {
        label: value,
        value,
      })
    }}
    onCreateOption={(inputValue) => {
      const value = sanitizeText(inputValue)
        .trim()
        .toUpperCase()

      if (value) {
        updateField('uom', {
          label: value,
          value,
        })
      }
    }}
    formatCreateLabel={(inputValue) =>
      `Add "${sanitizeText(inputValue).toUpperCase()}"`
    }
    isValidNewOption={(inputValue, _value, options) => {
      const value = sanitizeText(inputValue)
        .trim()
        .toLowerCase()

      return Boolean(
        value &&
          !options.some(
            (option) => option.value.toLowerCase() === value,
          ),
      )
    }}
    styles={creatableSelectStyles}
    menuPortalTarget={document.body}
  />

  {errors.uom && (
    <div className="part-field-error">{errors.uom}</div>
  )}
</CCol>
            <CCol md={3}>
              <label className="part-label">
                Barcode Type <span className="part-required">*</span>
              </label>
              <select
                className={`form-select ${errors.barcodeType ? 'part-error-input' : ''}`}
                value={form.barcodeType}
                onChange={(e) => updateField('barcodeType', e.target.value)}
              >
                <option value="">Select Barcode Type</option>
                {barcodeTypeOptions.map((type) => (
                  <option key={type} value={type}>{type}</option>
                ))}
              </select>
              {errors.barcodeType && (
                <div className="part-field-error">{errors.barcodeType}</div>
              )}
            </CCol>
          </CRow>

          <div className="part-form-actions">
            <CButton className="part-save-btn" onClick={handleSubmit} disabled={saving}>
              <FaSave className="me-2" />
              {saving ? 'SAVING...' : editId ? 'UPDATE' : 'SAVE'}
            </CButton>
            <CButton className="part-cancel-btn" onClick={resetForm} disabled={saving}>
              CANCEL
            </CButton>
          </div>
        </CCardBody>
      </CCard>

      <CCard className="part-table-card">
        <CCardBody>
          <div className="part-table-header">
            <div className="part-table-title">PART LIST</div>
            <CFormInput
              className="part-search-box"
              placeholder="Search..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          <DataTable
            columns={columns}
            data={filteredParts}
            pagination
            paginationPerPage={10}
            paginationRowsPerPageOptions={[10,25,50]}
            striped
            responsive
            highlightOnHover
            customStyles={customStyles}
            noDataComponent="No Part Records Found"
          />
        </CCardBody>
      </CCard>

      <CModal
        visible={showDeleteModal}
        onClose={() => setShowDeleteModal(false)}
        alignment="center"
        backdrop="static"
      >
        <CModalHeader className="border-0">
          <CModalTitle className="w-100 text-center text-danger fw-bold">
            Confirm Delete
          </CModalTitle>
        </CModalHeader>
        <CModalBody className="text-center">
          Are you sure you want to delete this Part?
          <div className="part-delete-info">
            <strong>Part Number: </strong>
            <span>{deletePart?.partNumber}</span>
            <br />
            <strong>Part Name: </strong>
            <span>{deletePart?.partName}</span>
          </div>
        </CModalBody>
        <CModalFooter className="border-0 justify-content-center">
          <CButton color="secondary" onClick={() => setShowDeleteModal(false)}>
            Cancel
          </CButton>
          <CButton color="danger" onClick={handleDelete}>
            Delete
          </CButton>
        </CModalFooter>
      </CModal>
    </div>
  )
}

export default PartMaster
