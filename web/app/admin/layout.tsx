import AdminGate from '../../components/AdminGate';
import './dashboard.css';
import './workspace.css';
export default function AdminLayout({children}:{children:React.ReactNode}){return <AdminGate>{children}</AdminGate>;}
