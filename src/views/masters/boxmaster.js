
import React, { useEffect, useRef, useState } from 'react'
import DataTable from 'react-data-table-component'

import {
  CButton,
  CFormInput,
  CCard,
  CCardBody,
  CModal,
  CModalHeader,
  CModalTitle,
  CModalBody,
  CModalFooter,
  CRow,
  CCol,
} from '@coreui/react'

import Select from 'react-select'

import { FaEdit, FaTrash, FaSave } from 'react-icons/fa'
import { toast } from 'react-toastify'

import API from '../../api.js'
import usePrivilege from '../hooks/usePrivilege.js'

import '../../assets/CSS/boxmaster.css'

// Box Name: allow letters, numbers, spaces, underscore and hyphen only.
const sanitizeBoxName = (value) => value.replace(/[^a-zA-Z0-9 _-]/g, '')

// Stuff Quantity: allow digits only. This blocks E, +, -, decimal points, etc.
const sanitizeStuffQuantity = (value) => value.replace(/[^0-9]/g, '')

const selectStyles = {
  control: (base, state) => ({
    ...base,
    minHeight: 42,
    height: 42,
    borderRadius: 7,
    borderColor: state.isFocused ? '#2456d6' : '#cfd6e4',
    boxShadow: state.isFocused ? '0 0 0 1px #2456d6' : 'none',
    '&:hover': {
      borderColor: '#2456d6',
    },
    fontSize: 12,
  }),

  valueContainer: (base) => ({
    ...base,
    padding: '0 11px',
  }),

  input: (base) => ({
    ...base,
    margin: 0,
    padding: 0,
  }),

  indicatorsContainer: (base) => ({
    ...base,
    height: 40,
  }),

  menu: (base) => ({
    ...base,
    zIndex: 9999,
    fontSize: 12,
  }),

  menuPortal: (base) => ({
    ...base,
    zIndex: 9999,
  }),

  option: (base, state) => ({
    ...base,
    backgroundColor: state.isFocused ? '#deebff' : '#fff',
    color: '#263238',
    cursor: 'pointer',
  }),

  placeholder: (base) => ({
    ...base,
    color: '#6c757d',
  }),

  singleValue: (base) => ({
    ...base,
    color: '#30394b',
  }),
}

const initialForm = {
  part: null,
  boxName: '',
  stuffQuantity: '',
}

const BoxMaster = () => {
  const [parts, setParts] = useState([])
  const [boxes, setBoxes] = useState([])

  const [form, setForm] = useState(initialForm)
  const [errors, setErrors] = useState({})

  const [search, setSearch] = useState('')
  const [editId, setEditId] = useState(null)

  const [showDeleteModal, setShowDeleteModal] = useState(false)
  const [deleteBox, setDeleteBox] = useState(null)

  const [saving, setSaving] = useState(false)

  const partRef = useRef(null)

  // =========================================
  // PRIVILEGES
  // =========================================
const { privileges: userPrivileges = [] } = usePrivilege();

const privilege =
  userPrivileges.find((p) => p.menuName === 'Box Master') || {};

  const canAdd = privilege?.canAdd === true
  const canEdit = privilege?.canEdit === true
  const canDelete = privilege?.canDelete === true

  // =========================================
  // INITIAL LOAD
  // =========================================

  useEffect(() => {
    loadParts()
    loadBoxes()

    const timer = setTimeout(() => {
      partRef.current?.focus()
    }, 200)

    return () => clearTimeout(timer)
  }, [])

  // =========================================
  // LOAD PART NUMBERS
  // =========================================

  const loadParts = async () => {
    try {
      const res = await API.get('/box/parts')

      setParts(
        (Array.isArray(res.data) ? res.data : []).map((item) => ({
          value: item.partId,
          label: item.partNumber,
          partName: item.partName,
          partType: item.partType,
          uom: item.uom,
        })),
      )
    } catch (err) {
      toast.error('Failed to load Part Numbers')
    }
  }

  // =========================================
  // LOAD BOX MASTER
  // =========================================

  const loadBoxes = async () => {
    try {
      const res = await API.get('/box')

      setBoxes(Array.isArray(res.data) ? res.data : [])
    } catch (err) {
      toast.error('Failed to load Box Master')
    }
  }

  // =========================================
  // UPDATE FORM FIELD
  // =========================================

  const updateField = (name, value) => {
    setForm((prev) => ({
      ...prev,
      [name]: value,
    }))

    setErrors((prev) => ({
      ...prev,
      [name]: '',
    }))
  }

  // =========================================
  // RESET FORM
  // =========================================

  const resetForm = () => {
    setForm(initialForm)
    setErrors({})
    setEditId(null)

    setTimeout(() => {
      partRef.current?.focus()
    }, 100)
  }

  // =========================================
  // PART NUMBER CHANGE
  // =========================================

  const handlePartChange = (selected) => {
    updateField('part', selected)
  }

  // =========================================
  // VALIDATION
  // =========================================

  const validate = () => {
    const nextErrors = {}

    const boxNamePattern = /^[A-Za-z0-9 _-]+$/
    const quantityPattern = /^[0-9]+$/

    if (!form.part) {
      nextErrors.part = 'Part Number is required'
    }

    if (!form.boxName.trim()) {
      nextErrors.boxName = 'Box Name is required'
    } else if (!boxNamePattern.test(form.boxName.trim())) {
      nextErrors.boxName =
        'Only letters, numbers, spaces, underscore (_) and hyphen (-) are allowed'
    }

    if (!form.stuffQuantity) {
      nextErrors.stuffQuantity = 'Stuff Quantity is required'
    } else if (!quantityPattern.test(String(form.stuffQuantity))) {
      nextErrors.stuffQuantity = 'Only numbers are allowed'
    } else if (
      !Number.isSafeInteger(Number(form.stuffQuantity)) ||
      Number(form.stuffQuantity) <= 0
    ) {
      nextErrors.stuffQuantity = 'Enter a valid quantity greater than 0'
    }

    // Duplicate validation for same Part Number
    const duplicateBox = boxes.some(
      (item) =>
        Number(item.partId) === Number(form.part?.value) &&
        (item.boxName || '').trim().toLowerCase() ===
          form.boxName.trim().toLowerCase() &&
        item.boxId !== editId,
    )

    if (duplicateBox) {
      nextErrors.boxName =
        'Box Name already exists for this Part Number'
    }

    setErrors(nextErrors)
    return Object.keys(nextErrors).length === 0
  }

  // =========================================
  // SAVE / UPDATE
  // =========================================

  const handleSubmit = async () => {
    if (saving) return
    
    if (!validate()) return

    const payload = {
      partId: Number(form.part.value),
      boxName: form.boxName.trim(),
      stuffQuantity: Number(form.stuffQuantity),
    }

    try {
      setSaving(true)

      if (editId) {
        await API.put(`/box/${editId}`, payload)

        toast.success('Box Updated Successfully')
      } else {
        await API.post('/box', payload)

        toast.success('Box Saved Successfully')
      }

      resetForm()

      await loadBoxes()
    } catch (err) {
      const message = err?.response?.data

      toast.error(
        typeof message === 'string'
          ? message
          : 'Box save failed',
      )
    } finally {
      setSaving(false)
    }
  }

  // =========================================
  // EDIT BOX
  // =========================================

  const handleEdit = (row) => {
    if (!canEdit) {
      toast.error('You do not have permission to edit')
      return
    }

    const selectedPart = parts.find(
      (item) => Number(item.value) === Number(row.partId),
    )

    if (!selectedPart) {
      toast.error('Part Number not found')
      return
    }

    setEditId(row.boxId)

    setForm({
      part: selectedPart,
      boxName: row.boxName || '',
      stuffQuantity:
        row.stuffQuantity != null
          ? String(row.stuffQuantity)
          : '',
    })

    setErrors({})

    window.scrollTo({
      top: 0,
      behavior: 'smooth',
    })

    setTimeout(() => {
      partRef.current?.focus()
    }, 100)
  }

  // =========================================
  // OPEN DELETE CONFIRMATION
  // =========================================

  const openDeleteModal = (row) => {
    if (!canDelete) {
      toast.error('You do not have permission to delete')
      return
    }

    setDeleteBox(row)
    setShowDeleteModal(true)
  }

  // =========================================
  // DELETE BOX
  // =========================================

  const handleDelete = async () => {
    if (!deleteBox) return

    try {
      await API.delete(`/box/${deleteBox.boxId}`)

      toast.success('Box Deleted Successfully')

      // Remove deleted record from grid
      setBoxes((prev) =>
        prev.filter((item) => item.boxId !== deleteBox.boxId),
      )

      // Clear form if deleted box is currently being edited
      if (editId === deleteBox.boxId) {
        resetForm()
      }
    } catch (err) {
      const message = err?.response?.data

      toast.error(
        typeof message === 'string'
          ? message
          : 'Box delete failed',
      )
    } finally {
      setShowDeleteModal(false)
      setDeleteBox(null)
    }
  }

  // =========================================
  // SEARCH
  // =========================================

  const filteredBoxes = boxes.filter((item) => {
    const term = search.toLowerCase().trim()

    return (
      (item.partNumber || '').toLowerCase().includes(term) ||
      (item.partName || '').toLowerCase().includes(term) ||
      (item.partType || '').toLowerCase().includes(term) ||
      (item.uom || '').toLowerCase().includes(term) ||
      (item.boxName || '').toLowerCase().includes(term) ||
      String(item.stuffQuantity || '').includes(term)
    )
  })

  // =========================================
  // DATATABLE COLUMNS
  // =========================================

  const columns = [
    {
      name: 'S.NO',
      width: '75px',
      center: true,
      cell: (row, index) => index + 1,
    },

    {
      name: 'PART NUMBER',
      selector: (row) => row.partNumber,
      sortable: true,
      minWidth: '145px',
    },

    {
      name: 'PART NAME',
      selector: (row) => row.partName,
      sortable: true,
      minWidth: '150px',
    },

    {
      name: 'PART TYPE',
      selector: (row) => row.partType,
      sortable: true,
      minWidth: '145px',
    },

    {
      name: 'UOM',
      selector: (row) => row.uom,
      sortable: true,
      center: true,
      width: '100px',
    },

    {
      name: 'BOX NAME',
      selector: (row) => row.boxName,
      sortable: true,
      minWidth: '160px',
    },

    {
      name: 'STUFF QUANTITY',
      selector: (row) => row.stuffQuantity,
      sortable: true,
      center: true,
      minWidth: '145px',
    },

    {
      name: 'ACTIONS',
      center: true,
      width: '125px',

      cell: (row) => (
        <div className="box-action-wrapper">

        {privilege?.canEdit && (
  <button
    type="button"
    className="box-action-btn box-edit-btn"
    title="Edit"
    onClick={() => handleEdit(row)}
  >
    <FaEdit />
  </button>
)}

         {privilege?.canDelete && (
  <button
    type="button"
    className="box-action-btn box-delete-btn"
    title="Delete"
    onClick={() => openDeleteModal(row)}
  >
    <FaTrash />
  </button>
)}

        </div>
      ),
    },
  ]

  // =========================================
  // DATATABLE STYLE
  // =========================================

const customStyles = {
  rows: {
    style: {
      minHeight: '55px',
    },
  },
  headCells: {
    style: {
      justifyContent: 'center',
      fontSize: '14px',
      fontWeight: '700',
    },
  },
  cells: {
    style: {
      justifyContent: 'center',
      fontSize: '14px',
    },
  },
}

  // =========================================
  // UI
  // =========================================

  return (
    <div className="box-master-page">

      {/* =====================================
          BOX DETAILS
      ===================================== */}

      <CCard className="box-form-card">
        <CCardBody>

          <div className="box-section-title">
            BOX DETAILS
          </div>

          <CRow className="g-3">

            {/* PART NUMBER */}

            <CCol md={3}>
              <label className="box-label">
                Part Number <span className="box-required">*</span>
              </label>

              <Select
                ref={partRef}
                classNamePrefix="box-select"
                className={errors.part ? 'box-select-error' : ''}
                isClearable
                isSearchable
                placeholder="Select Part Number"
                options={parts}
                value={form.part}
                onChange={handlePartChange}
                styles={selectStyles}
                menuPortalTarget={document.body}
              />

              {errors.part && (
                <div className="box-field-error">
                  {errors.part}
                </div>
              )}
            </CCol>

            {/* PART NAME */}

            <CCol md={3}>
              <label className="box-label">
                Part Name <span className="box-required">*</span>
              </label>

              <CFormInput
                value={form.part?.partName || ''}
                placeholder="Part Name"
                readOnly
              />
            </CCol>

            {/* PART TYPE */}

            <CCol md={3}>
              <label className="box-label">
                Part Type <span className="box-required">*</span>
              </label>

              <CFormInput
                value={form.part?.partType || ''}
                placeholder="Part Type"
                readOnly
              />
            </CCol>

            {/* UOM */}

            <CCol md={3}>
              <label className="box-label">
                UOM <span className="box-required">*</span>
              </label>

              <CFormInput
                value={form.part?.uom || ''}
                placeholder="UOM"
                readOnly
              />
            </CCol>

            {/* BOX NAME */}

            <CCol md={3}>
              <label className="box-label">
                Box Name <span className="box-required">*</span>
              </label>

              <CFormInput
                value={form.boxName}
                placeholder="Enter Box Name"
                maxLength={150}
                className={errors.boxName ? 'box-error-input' : ''}
                onChange={(e) =>
                  updateField('boxName', sanitizeBoxName(e.target.value))
                }
              />

              {errors.boxName && (
                <div className="box-field-error">
                  {errors.boxName}
                </div>
              )}
            </CCol>

            {/* STUFF QUANTITY */}

            <CCol md={3}>
              <label className="box-label">
                Stuff Quantity <span className="box-required">*</span>
              </label>

              <CFormInput
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                autoComplete="off"
                value={form.stuffQuantity}
                placeholder="Enter Stuff Quantity"
                maxLength={9}
                className={
                  errors.stuffQuantity ? 'box-error-input' : ''
                }
                onChange={(e) =>
                  updateField(
                    'stuffQuantity',
                    sanitizeStuffQuantity(e.target.value),
                  )
                }
              />

              {errors.stuffQuantity && (
                <div className="box-field-error">
                  {errors.stuffQuantity}
                </div>
              )}
            </CCol>

          </CRow>

          {/* SAVE / UPDATE / CANCEL */}

          <div className="box-form-actions">

  <CButton
    className="box-save-btn"
    onClick={handleSubmit}
    disabled={saving}
  >
    <FaSave className="me-2" />

    {saving
      ? 'SAVING...'
      : editId
        ? 'UPDATE'
        : 'SAVE'}
  </CButton>

  <CButton
    className="box-cancel-btn"
    onClick={resetForm}
    disabled={saving}
  >
    CANCEL
  </CButton>

</div>

        </CCardBody>
      </CCard>

      {/* =====================================
          BOX MASTER TABLE
      ===================================== */}

      <CCard className="box-table-card">
        <CCardBody>

          <div className="box-table-header">

            <div className="box-table-title">
              BOX MASTER
            </div>

            <CFormInput
              className="box-search-box"
              placeholder="Search..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />

          </div>

          <DataTable
            columns={columns}
            data={filteredBoxes}
            pagination
            paginationPerPage={10}
            paginationRowsPerPageOptions={[10,25,50]}
            striped
            responsive
            highlightOnHover
            customStyles={customStyles}
            noDataComponent="No Box Records Found"
          />

        </CCardBody>
      </CCard>

      {/* =====================================
          DELETE CONFIRMATION MODAL
      ===================================== */}

      <CModal
        visible={showDeleteModal}
        onClose={() => {
          setShowDeleteModal(false)
          setDeleteBox(null)
        }}
        alignment="center"
        backdrop="static"
      >

        <CModalHeader className="border-0">
          <CModalTitle className="w-100 text-center text-danger fw-bold">
            Confirm Delete
          </CModalTitle>
        </CModalHeader>

        <CModalBody className="text-center">

          Are you sure you want to delete this Box?

          <div className="box-delete-info">

            <strong>Part Number: </strong>
            <span>{deleteBox?.partNumber}</span>

            <br />

            <strong>Part Name: </strong>
            <span>{deleteBox?.partName}</span>

            <br />

            <strong>Box Name: </strong>
            <span>{deleteBox?.boxName}</span>

            <br />

            <strong>Stuff Quantity: </strong>
            <span>{deleteBox?.stuffQuantity}</span>

          </div>

        </CModalBody>

        <CModalFooter className="border-0 justify-content-center">

          <CButton
            color="secondary"
            onClick={() => {
              setShowDeleteModal(false)
              setDeleteBox(null)
            }}
          >
            Cancel
          </CButton>

          <CButton
            color="danger"
            onClick={handleDelete}
          >
            Delete
          </CButton>

        </CModalFooter>

      </CModal>

    </div>
  )
}

export default BoxMaster
