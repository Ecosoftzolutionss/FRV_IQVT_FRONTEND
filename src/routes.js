import React from 'react'

// const Dashboard = React.lazy(() => import('./views/dashboard/Dashboard'))
const Users = React.lazy(() => import('./views/masters/users'));
const Company = React.lazy(() => import('./views/masters/company'));
const PartMaster = React.lazy(() => import('./views/masters/partmaster'));
const BoxMaster = React.lazy(() => import('./views/masters/boxmaster'));
const BoxLabelGeneration = React.lazy(() => import('./views/transaction/boxlabelgeneration'));
const PartScan = React.lazy(() => import('./views/transaction/partscan'));
const GateExit = React.lazy(() => import('./views/transaction/gateexit'));
const  ScanInvoice = React.lazy(() => import('./views/transaction/scaninvoice'));
const  Reports = React.lazy(() => import('./views/report/reports'));
const  boxReports = React.lazy(() => import('./views/report/boxlabelreport'));
const  MailSettings = React.lazy(() => import('./views/masters/mailsetting'));
const routes = [
  { path: '/', exact: true, name: 'Home' },
  // { path: '/dashboard', name: 'Dashboard', element: Dashboard },
  { path: '/masters/users', name: 'User Master', element: Users },
  { path: '/masters/company', name: 'Customer Master', element: Company },
  { path: '/masters/part', name: 'Part Master', element: PartMaster },
  { path: '/masters/box', name: 'Box Master', element: BoxMaster },
  { path: '/transaction/boxlabelgeneration', name: 'Box Label Generation', element: BoxLabelGeneration },
  { path: '/masters/mailsetting', name: 'Mail Settings', element: MailSettings },
  { path: '/transaction/partscan', name: 'Part Scan', element: PartScan },
  { path: '/transaction/gateexit', name: 'Gate Exit', element: GateExit },
  { path: '/transaction/scaninvoice', name: 'Scan Invoice', element: ScanInvoice },
  { path: '/report/reports', name: 'Reports', element: Reports },
  { path: '/report/boxlabelreports', name: 'Box Label Reports', element: boxReports }
 
]

export default routes
