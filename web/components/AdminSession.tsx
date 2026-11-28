"use client";
import {createContext,useContext,useState,type ReactNode} from 'react';
import {useRouter} from 'next/navigation';
const Context=createContext<{token:string;setToken:(value:string)=>void}>({token:'',setToken:()=>{}});
export function AdminSession({children}:{children:ReactNode}){const [token,setToken]=useState('');const router=useRouter();return <Context.Provider value={{token,setToken}}><div style={{display:'contents'}} onClickCapture={event=>{if(event.defaultPrevented||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey||event.button!==0)return;const anchor=(event.target as HTMLElement).closest('a');const href=anchor?.getAttribute('href');if(anchor&&!anchor.target&&!anchor.hasAttribute('download')&&href&&(href==='/login'||href.startsWith('/admin'))){event.preventDefault();router.push(href);}}}>{children}</div></Context.Provider>;}
export const useAdminSession=()=>useContext(Context);
