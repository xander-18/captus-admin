import { useAuth } from "../context/AuthContext";

export default function BotonPriv({ privilegeName, hideIfDenied = false, disabled, children, ...props }) {
  const { tienePrivilegio } = useAuth();
  const permitido = !privilegeName || tienePrivilegio(privilegeName);

  if (!permitido && hideIfDenied) return null;

  return (
    <button type="button" {...props} disabled={disabled || !permitido}>
      {children}
    </button>
  );
}