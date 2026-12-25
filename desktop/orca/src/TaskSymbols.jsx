// Hand-drawn glyphs from the approved desktop comparison.
export function createSymbols(React) {
  const shapes={
    list:<><path d="m3 6 1.8 1.8L8 4M3 13l1.8 1.8L8 11M12 6h9m-9 7h9M3 20h18"/></>,
    message:<><path d="M8 18.5H5a2.5 2.5 0 0 1-2.5-2.6V6A2.5 2.5 0 0 1 5 3.5h14A2.5 2.5 0 0 1 21.5 6v9.9a2.5 2.5 0 0 1-2.5 2.6h-6l-5 3zM7 9h10M7 13h6"/></>,
    folder:<><path d="M2 6.2A2.2 2.2 0 0 1 4.2 4H9l2.6 2.8h8.2A2.2 2.2 0 0 1 22 9v8.8a2.2 2.2 0 0 1-2.2 2.2H4.2A2.2 2.2 0 0 1 2 17.8Z" fill="currentColor" fillOpacity=".09"/><path d="M2 10h20"/></>,
    bolt:<><path d="M13.5 2 4 14h7l-.5 8L20 9.5h-7z"/></>,
    find:<><circle cx="10.5" cy="10.5" r="7.5"/><path d="m16 16 5.5 5.5"/></>,
    plus:<><path d="M4 12h16M12 4v16"/></>,
    gear:<><path d="M9.8 2h4.4l.7 2.6 2.2 1.2 2.6-.7 2.2 3.8-1.9 1.9v2.4l1.9 1.9-2.2 3.8-2.6-.7-2.2 1.2-.7 2.6H9.8l-.7-2.6-2.2-1.2-2.6.7-2.2-3.8L4 13.2v-2.4L2.1 8.9l2.2-3.8 2.6.7 2.2-1.2z"/><circle cx="12" cy="12" r="3.7"/></>,
    down:<><path d="m6 9 6 6 6-6"/></>,
    sort:<><path d="M12 4v16m-6-6 6 6 6-6"/></>,
    filter:<><path d="M3 7h5m4 0h9M3 17h10m4 0h4"/><circle cx="10" cy="7" r="2.2"/><circle cx="15" cy="17" r="2.2"/></>,
    clock:<><circle cx="12" cy="12" r="9.25"/><path d="M12 6.5V12l3.5 2"/></>,
    loader:<><path d="M18.8 5.7A9.3 9.3 0 1 0 21.3 12M19 2v4h-4"/><path d="m10 8.5 5.5 3.5-5.5 3.5z" fill="currentColor" strokeWidth="1"/></>,
    alert:<><path d="m10.2 4.2-8 14a2 2 0 0 0 1.8 3h16a2 2 0 0 0 1.8-3l-8-14a2.1 2.1 0 0 0-3.6 0ZM12 9v5m0 3v.1"/></>,
    checkCircle:<><circle cx="12" cy="12" r="9.25"/><path d="m7.5 12 3.2 3.2 5.8-6.4"/></>,
    fileSearch:<><path d="M12 21H5a1.8 1.8 0 0 1-1.8-1.8V4A1.8 1.8 0 0 1 5 2.2h8l5.5 5.5V10M13 2.2v5.5h5.5M7 9h3M7 13h2"/><circle cx="16.4" cy="15.6" r="4"/><path d="m19.3 18.5 3.1 3.1"/></>,
    fileUp:<><path d="M13 21H5a1.8 1.8 0 0 1-1.8-1.8V4A1.8 1.8 0 0 1 5 2.2h8l5.5 5.5V11M13 2.2v5.5h5.5M7 9h3m-3 4h5m6.5 8v-6m-3 3 3-3 3 3"/></>,
    terminal:<><rect x="2" y="4" width="20" height="16" rx="2.6"/><path d="M6 12h2m4 0h6M6 16h6m4 0h2"/></>,
    workflow:<><rect x="9" y="2" width="6" height="6" rx="1.5"/><rect x="2" y="16" width="6" height="6" rx="1.5"/><rect x="16" y="16" width="6" height="6" rx="1.5"/><path d="M12 8v4m-7 4v-4h14v4"/></>,
    open:<><path d="M6 18 18 6M7 6h11v11"/></>,
    file:<><path d="M6 2h8l5.5 5.5V20a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2Z" fill="#eff5ff"/><path d="M14 2v5.5h5.5M8 12h8m-8 4h6"/></>,
    safe:<><path d="m3.8 5 8.2-3 8.2 3v6c0 5.5-4.6 9.2-8.2 11-3.6-1.8-8.2-5.5-8.2-11Z"/><path d="m8.4 11.8 2.5 2.6 5-5.2"/></>,
    mac:<><rect x="2" y="3" width="20" height="14" rx="2"/><path d="M12 17v4m-5 0h10"/></>,
    previous:<path d="m15 6-6 6 6 6"/>,
    next:<path d="m9 6 6 6-6 6"/>,
    close:<path d="m6 6 12 12M6 18 18 6"/>,
    tick:<path d="m4 12 5 5 11-11"/>,
    refresh:<path d="M20 11a8 8 0 1 0-1 6M20 4v7h-7"/>,
    more:<path d="M4 6h16M4 12h16M4 18h16"/>,
    stop:<rect x="5" y="5" width="14" height="14" rx="2"/>
  }
  function Icon({name,...props}){
    return <svg className="tb-glyph" aria-hidden="true" viewBox="0 0 24 24" {...props}>{shapes[name]||shapes.file}</svg>
  }
  function Brand(){
    return <svg viewBox="0 0 36 36" aria-hidden="true"><path fill="#85c4ff" d="M3 7a3 3 0 0 1 3-3h16l-6 6H9v15l-6 6z"/><path fill="#fff" d="M33 29a3 3 0 0 1-3 3H13l6-6h8V11l6-6z"/><path fill="#fff" d="m10 18 3.5-3.5 3.3 3.3L29 5.6l3.5 3.5-15.7 15.7Z"/></svg>
  }
  return {Icon,Brand}
}
