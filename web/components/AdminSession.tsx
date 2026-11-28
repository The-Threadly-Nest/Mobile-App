"use client";
import {createContext,useContext,useState,type ReactNode} from 'react';
const Context=createContext<{token:string;setToken:(value:string)=>void}>({token:'',setToken:()=>{}});
export function AdminSession({children}:{children:ReactNode}){const [token,setToken]=useState('');return <Context.Provider value={{token,setToken}}>{children}</Context.Provider>;}
export const useAdminSession=()=>useContext(Context);
