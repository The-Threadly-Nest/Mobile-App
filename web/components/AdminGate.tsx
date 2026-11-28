"use client";
import {useEffect,type ReactNode} from 'react';
import {useRouter} from 'next/navigation';
import {useAdminSession} from './AdminSession';
export default function AdminGate({children}:{children:ReactNode}){
 const {token}=useAdminSession();const router=useRouter();
 useEffect(()=>{if(!token)router.replace('/login');},[token,router]);
 return token?<>{children}</>:null;
}
