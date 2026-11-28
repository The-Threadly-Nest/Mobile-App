import type {Metadata} from 'next';
import WaitlistAdmin from '../../components/WaitlistAdmin';
export const metadata:Metadata={title:'Login — Owuja',robots:{index:false,follow:false}};
export default function LoginPage(){return <WaitlistAdmin loginOnly/>;}
