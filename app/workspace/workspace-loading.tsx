export function WorkspaceLoading({label="جارٍ التحميل"}:{label?:string;compact?:boolean}){
 return <div className="zt-loading-quiet" role="status" aria-live="polite"><span className="zt-loading-dot" aria-hidden="true"/><span>{label}</span></div>;
}
