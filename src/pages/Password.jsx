import React, { useState, useMemo, useEffect } from 'react';
import {
  ThemeProvider,
  createTheme,
  CssBaseline,
  Box,
  Typography,
  TextField,
  InputAdornment,
  IconButton,
  ListItemButton,
  ListItemText,
  Collapse,
  Chip,
  Stack,
  Menu,
  MenuItem,
  Divider,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Button,
  Fab,
  Snackbar,
  Alert,
  Pagination,
  Paper,
  useMediaQuery,
  useTheme
} from '@mui/material';
import {
  Search,
  Plus,
  Copy,
  Check,
  Eye,
  EyeOff,
  MoreVertical,
  ChevronDown,
  ChevronRight,
  Trash2,
  Edit,
  History,
  X,
  Clock,
  Lock
} from 'lucide-react';

// ───────────────────────── Theme ─────────────────────────
// Misma paleta y tipografía que el resto del dashboard (azul #1a56db, Inter, fondo #f5f6fa).
const theme = createTheme({
  palette: {
    mode: 'light',
    primary: { main: '#1a56db', dark: '#1648c8' },
    secondary: { main: '#0D9488' },
    warning: { main: '#B45309' },
    error: { main: '#DC2626' },
    background: { default: '#f5f6fa', paper: '#FFFFFF' },
    text: { primary: '#111827', secondary: '#6B7280' },
    divider: '#E5E7EB'
  },
  shape: { borderRadius: 8 },
  typography: {
    fontFamily: "'Inter', system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif",
    h6: { fontWeight: 600 },
    button: { textTransform: 'none', fontWeight: 600 }
  },
  components: {
    MuiButton: {
      styleOverrides: { root: { boxShadow: 'none', '&:hover': { boxShadow: 'none' } } }
    }
  }
});

const AVATAR_COLORS = ['#1a56db', '#0D9488', '#B45309', '#7C3AED', '#DB2777', '#0891B2', '#65A30D', '#DC2626'];
const colorForName = (name) => {
  const sum = [...(name || '?')].reduce((a, c) => a + c.charCodeAt(0), 0);
  return AVATAR_COLORS[sum % AVATAR_COLORS.length];
};
const initialsForName = (name) =>
  (name || '?').trim().split(/\s+/).slice(0, 2).map(w => w[0]).join('').toUpperCase();

const uid = () => `id-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

// ───────────────────────── Datos ─────────────────────────
// a(dispositivo, usuario/correo, contraseña, { gp: clave Gmail, gmail: correo Gmail, ip, sn: serial, note })
const a = (device, user, password, o = {}) => ({
  device, user, password,
  gmail: o.gmail || '',
  gmailPassword: o.gp || '',
  ip: o.ip || '',
  serial: o.sn || '',
  note: o.note || ''
});

const DATA = [
  // ⬇⬇⬇ PEGA AQUÍ, SIN CAMBIOS, el contenido de tu `const DATA = [ ... ]` actual ⬇⬇⬇
  // (No lo reescribí para no arriesgar errores en las credenciales.)
  // Si ya abriste la página en este navegador, los datos guardados (localStorage) se mantienen aunque esto quede vacío.
];

const initialClients = DATA.map(([client, items], ci) => ({
  id: `seed-${ci}`,
  client,
  accesses: items.map((it, ri) => ({
    id: `seed-${ci}-${ri}`,
    ...it,
    lastUpdated: '',
    history: []
  }))
}));

const emptyAccess = () => ({
  id: uid(), device: '', user: '', password: '', gmail: '', gmailPassword: '', ip: '', serial: '', note: '', lastUpdated: '', history: []
});

const STORAGE_KEY = 'accesos-v3';
const loadClients = () => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch (e) { /* sin almacenamiento: se usan los datos iniciales */ }
  return initialClients;
};

// ───────────────────────── Copiar ─────────────────────────
async function copyText(text) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch (e) { /* se intenta el método alternativo */ }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(ta);
    return ok;
  } catch (e) {
    return false;
  }
}

// ───────────────────────── Formato de lo que se copia ─────────────────────────
// Para cambiar cómo sale el texto copiado, edita solo estas dos funciones.

// Una pareja (usuario + contraseña):
//   Usuario: admin
//   Contraseña: Hik102030
const pairText = (rows) =>
  rows.filter(r => r.value).map(r => `${r.label}: ${r.value}`).join('\n');

// Todo el acceso (todas las parejas + IP, serial y nota):
//   KING REAL SECURITY – DVR HIKVISION
//   Usuario: admin
//   Contraseña: Hik102030
//   IP: 192.168.100.108
const accessText = (client, access, pairs) =>
  [
    `${client} – ${access.device}`,
    ...pairs.map(p => pairText(p.rows)),
    access.ip && `IP: ${access.ip}`,
    access.serial && `S/N: ${access.serial}`,
    access.note && `Nota: ${access.note}`
  ].filter(Boolean).join('\n');

// ───────────────────────── Línea con su botón de copiar ─────────────────────────
// Un clic sobre el valor (o sobre el icono) copia SOLO esa línea.
function CopyLine({ label, value, secret, onCopy, color }) {
  const [show, setShow] = useState(false);
  const [copied, setCopied] = useState(false);
  if (!value) return null;
  const hidden = secret && !show;

  const handleCopy = async () => {
    const ok = await onCopy(value, label);
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1200);
    }
  };

  return (
    <Stack direction="row" alignItems="center" spacing={0.5} sx={{ minHeight: 36 }}>
      <Typography sx={{ width: 84, flexShrink: 0, fontSize: 12, fontWeight: 500, color: 'text.secondary' }}>
        {label}
      </Typography>
      <Box
        onClick={handleCopy}
        title="Clic para copiar"
        sx={{
          flexGrow: 1,
          minWidth: 0,
          cursor: 'pointer',
          px: 1,
          py: 0.5,
          borderRadius: '6px',
          transition: 'background-color .12s',
          '&:hover': { bgcolor: '#EEF2F7' }
        }}
      >
        <Typography
          sx={{
            fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
            fontSize: '0.85rem',
            fontWeight: 600,
            color: color || 'text.primary',
            wordBreak: 'break-all'
          }}
        >
          {hidden ? '••••••••••' : value}
        </Typography>
      </Box>
      {secret && (
        <IconButton size="small" onClick={() => setShow(s => !s)} title={show ? 'Ocultar' : 'Ver'} sx={{ color: 'text.secondary' }}>
          {show ? <EyeOff size={16} /> : <Eye size={16} />}
        </IconButton>
      )}
      <IconButton
        size="small"
        onClick={handleCopy}
        title={`Copiar ${label.toLowerCase()}`}
        sx={{ color: copied ? '#15803D' : 'primary.main' }}
      >
        {copied ? <Check size={16} /> : <Copy size={16} />}
      </IconButton>
    </Stack>
  );
}

// ───────────────────────── Tarjeta de un acceso ─────────────────────────
// Cada acceso puede tener hasta DOS parejas de credenciales (principal y Gmail).
// Cada pareja tiene su botón "Copiar ambos"; "Copiar todo" junta todas.
function AccessCard({ client, access, onCopy, onMenu }) {
  const userLabel = (access.user || '').includes('@') ? 'Correo' : 'Usuario';

  const pairs = [];
  if (access.user || access.password) {
    pairs.push({
      key: 'main',
      title: 'Credenciales',
      done: `${userLabel} y contraseña copiados`,
      rows: [
        { label: userLabel, value: access.user },
        { label: 'Contraseña', value: access.password, secret: true }
      ]
    });
  }
  if (access.gmail || access.gmailPassword) {
    pairs.push({
      key: 'gmail',
      title: 'Gmail',
      done: 'Gmail y clave copiados',
      rows: [
        { label: 'Gmail', value: access.gmail },
        { label: 'Clave Gmail', value: access.gmailPassword, secret: true }
      ]
    });
  }

  const hasExtras = access.ip || access.serial || access.note;
  const showAll = pairs.length > 1 || hasExtras;

  return (
    <Box
      sx={{
        bgcolor: '#F8FAFC',
        border: '1px solid #E2E8F0',
        borderRadius: '10px',
        p: 1.5,
        minWidth: 0
      }}
    >
      <Stack direction="row" alignItems="center" spacing={1}>
        <Typography sx={{ flexGrow: 1, minWidth: 0, fontWeight: 700, fontSize: '0.9rem' }} noWrap title={access.device}>
          {access.device}
        </Typography>
        {showAll && (
          <Button
            size="small"
            variant="outlined"
            startIcon={<Copy size={14} />}
            onClick={() => onCopy(accessText(client, access, pairs), 'Acceso', 'Acceso completo copiado')}
            title="Copia credenciales, IP, serial y nota"
            sx={{ fontSize: 12, py: 0.25, px: 1, borderColor: '#CBD5E1', color: 'text.primary', bgcolor: '#fff', '&:hover': { borderColor: 'primary.main', bgcolor: '#EFF6FF' } }}
          >
            Copiar todo
          </Button>
        )}
        <IconButton size="small" onClick={onMenu} title="Más opciones" sx={{ color: 'text.secondary' }}>
          <MoreVertical size={17} />
        </IconButton>
      </Stack>

      {pairs.map((p, i) => {
        const both = p.rows.every(r => r.value);
        return (
          <Box
            key={p.key}
            sx={{ mt: 1, pt: i === 0 ? 0 : 1, borderTop: i === 0 ? 'none' : '1px dashed #CBD5E1' }}
          >
            <Stack direction="row" alignItems="center" sx={{ mb: 0.25 }}>
              <Typography
                sx={{ flexGrow: 1, fontSize: 11, fontWeight: 700, letterSpacing: '.06em', textTransform: 'uppercase', color: '#94A3B8' }}
              >
                {p.title}
              </Typography>
              {both && (
                <Button
                  size="small"
                  startIcon={<Copy size={14} />}
                  onClick={() => onCopy(pairText(p.rows), p.title, p.done)}
                  title={`Copia ${p.rows[0].label.toLowerCase()} y ${p.rows[1].label.toLowerCase()} juntos`}
                  sx={{
                    fontSize: 12,
                    py: 0.25,
                    px: 1,
                    minWidth: 0,
                    color: 'primary.main',
                    bgcolor: '#EFF6FF',
                    '&:hover': { bgcolor: '#DBEAFE' }
                  }}
                >
                  Copiar ambos
                </Button>
              )}
            </Stack>
            {p.rows.map(r => (
              <CopyLine key={r.label} label={r.label} value={r.value} secret={r.secret} onCopy={onCopy} />
            ))}
          </Box>
        );
      })}

      {hasExtras && (
        <Stack direction="row" spacing={0.75} flexWrap="wrap" sx={{ mt: 1, rowGap: 0.5 }}>
          {access.ip && (
            <Chip
              size="small" variant="outlined" clickable
              label={`IP ${access.ip}`}
              onClick={() => onCopy(access.ip, 'IP')}
              sx={{ fontSize: '0.75rem', height: 24, bgcolor: '#fff' }}
            />
          )}
          {access.serial && (
            <Chip
              size="small" variant="outlined" clickable
              label={`S/N ${access.serial}`}
              onClick={() => onCopy(access.serial, 'Serial')}
              sx={{ fontSize: '0.75rem', height: 24, bgcolor: '#fff' }}
            />
          )}
          {access.note && (
            <Chip
              size="small" variant="outlined"
              label={access.note}
              sx={{ fontSize: '0.75rem', height: 24, maxWidth: '100%', bgcolor: '#fff' }}
            />
          )}
        </Stack>
      )}
    </Box>
  );
}

// ───────────────────────── App ─────────────────────────
function PasswordApp() {
  const muiTheme = useTheme();
  const isMobile = useMediaQuery(muiTheme.breakpoints.down('sm'));

  const [clients, setClients] = useState(loadClients);
  const [searchTerm, setSearchTerm] = useState('');
  const [expanded, setExpanded] = useState(() => new Set());
  const [snackbar, setSnackbar] = useState({ open: false, message: '', severity: 'success' });
  const [currentPage, setCurrentPage] = useState(1);
  const clientsPerPage = 8;

  // Menú
  const [menuAnchor, setMenuAnchor] = useState(null);
  const [menuAccess, setMenuAccess] = useState(null);
  const [menuClient, setMenuClient] = useState(null);

  // Agregar / editar
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editClientId, setEditClientId] = useState(null);
  const [formClient, setFormClient] = useState('');
  const [formAccesses, setFormAccesses] = useState([]);

  // Historial
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);
  const [historyAccess, setHistoryAccess] = useState(null);

  useEffect(() => {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(clients)); } catch (e) { /* ignorar */ }
  }, [clients]);

  // ── búsqueda / paginación ──
  const filteredClients = useMemo(() => {
    const term = searchTerm.toLowerCase().trim();
    if (!term) return clients;
    return clients
      .map(c => {
        if (c.client.toLowerCase().includes(term)) return c;
        const matches = c.accesses.filter(x =>
          [x.device, x.user, x.gmail, x.ip, x.serial, x.note].some(v => (v || '').toLowerCase().includes(term))
        );
        return matches.length ? { ...c, accesses: matches } : null;
      })
      .filter(Boolean);
  }, [clients, searchTerm]);

  useEffect(() => {
    setCurrentPage(1);
    if (searchTerm.trim()) {
      setExpanded(new Set(filteredClients.map(c => c.id)));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchTerm]);

  const totalPages = Math.max(1, Math.ceil(filteredClients.length / clientsPerPage));
  const pagedClients = filteredClients.slice(
    (currentPage - 1) * clientsPerPage,
    currentPage * clientsPerPage
  );
  const totalAccesses = filteredClients.reduce((s, c) => s + c.accesses.length, 0);

  // ── helpers ──
  const toast = (message, severity = 'success') => setSnackbar({ open: true, message, severity });

  // Copia `text`. Devuelve true/false para que quien llama pueda mostrar su propio aviso.
  // `done` (opcional) es el mensaje de éxito; si no se pasa, sale "<label> copiado".
  const copy = async (text, label, done) => {
    if (!text) return false;
    const ok = await copyText(text);
    toast(ok ? (done || `${label} copiado`) : `No se pudo copiar ${label.toLowerCase()}`, ok ? 'success' : 'error');
    return ok;
  };

  const toggleExpanded = (clientId) => {
    setExpanded(prev => {
      const next = new Set(prev);
      next.has(clientId) ? next.delete(clientId) : next.add(clientId);
      return next;
    });
  };

  const openMenu = (event, client, access) => {
    event.stopPropagation();
    setMenuAnchor(event.currentTarget);
    setMenuClient(client);
    setMenuAccess(access);
  };
  const closeMenu = () => { setMenuAnchor(null); setMenuAccess(null); setMenuClient(null); };

  // ── CRUD ──
  const openNewClient = () => {
    setEditClientId(null); setFormClient(''); setFormAccesses([emptyAccess()]); setIsModalOpen(true);
  };
  const openEditClient = (clientEntry) => {
    // Se busca el cliente completo (la vista filtrada puede mostrar solo parte de sus accesos)
    const full = clients.find(c => c.id === clientEntry.id) || clientEntry;
    setEditClientId(full.id);
    setFormClient(full.client);
    setFormAccesses(full.accesses.map(x => ({ ...x })));
    setIsModalOpen(true);
  };
  const openQuickAdd = (clientEntry) => {
    const full = clients.find(c => c.id === clientEntry.id) || clientEntry;
    setEditClientId(full.id);
    setFormClient(full.client);
    setFormAccesses([...full.accesses.map(x => ({ ...x })), emptyAccess()]);
    setIsModalOpen(true);
  };
  const closeModal = () => { setIsModalOpen(false); setEditClientId(null); setFormAccesses([]); };

  const updateFormAccess = (index, field, value) =>
    setFormAccesses(prev => prev.map((x, i) => (i === index ? { ...x, [field]: value } : x)));
  const addFormAccessRow = () => setFormAccesses(prev => [...prev, emptyAccess()]);
  const removeFormAccessRow = (index) => setFormAccesses(prev => prev.filter((_, i) => i !== index));

  const isFormValid = formClient.trim() && formAccesses.length > 0 &&
    formAccesses.every(x => x.device.trim());

  const clean = (x) => ({
    ...x,
    device: x.device.trim(),
    user: (x.user || '').trim(),
    password: (x.password || '').trim(),
    gmail: (x.gmail || '').trim(),
    gmailPassword: (x.gmailPassword || '').trim(),
    ip: (x.ip || '').trim(),
    serial: (x.serial || '').trim(),
    note: (x.note || '').trim()
  });

  const saveClient = () => {
    if (!isFormValid) return;
    const currentDate = new Date().toLocaleString('es-PE', {
      day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit'
    });

    if (editClientId) {
      setClients(prev => prev.map(c => {
        if (c.id !== editClientId) return c;
        const prevById = Object.fromEntries(c.accesses.map(x => [x.id, x]));
        const newAccesses = formAccesses.map(raw => {
          const x = clean(raw);
          const old = prevById[x.id];
          if (!old) return { ...x, lastUpdated: currentDate, history: [] };
          const changed = old.password !== x.password || (old.gmailPassword || '') !== x.gmailPassword;
          const history = changed
            ? [{ password: old.password || '', gmailPassword: old.gmailPassword || '', date: currentDate }, ...(old.history || [])]
            : old.history || [];
          return { ...x, lastUpdated: changed ? currentDate : old.lastUpdated, history };
        });
        return { ...c, client: formClient.trim(), accesses: newAccesses };
      }));
    } else {
      const newId = uid();
      setClients(prev => [
        { id: newId, client: formClient.trim(), accesses: formAccesses.map(raw => ({ ...clean(raw), lastUpdated: currentDate, history: [] })) },
        ...prev
      ]);
      setExpanded(prev => new Set(prev).add(newId));
    }
    closeModal();
    toast('Cliente guardado');
  };

  const deleteClient = (clientId) => {
    if (!window.confirm('¿Borrar este cliente y todos sus accesos? Esta acción no se puede deshacer.')) return;
    setClients(prev => prev.filter(c => c.id !== clientId));
    toast('Cliente eliminado');
  };

  const deleteAccess = (clientId, accessId) => {
    if (!window.confirm('¿Eliminar este acceso?')) return;
    setClients(prev =>
      prev.map(c => (c.id === clientId ? { ...c, accesses: c.accesses.filter(x => x.id !== accessId) } : c))
        .filter(c => c.accesses.length > 0)
    );
    toast('Acceso eliminado');
  };

  const openHistory = (access) => { setHistoryAccess(access); setIsHistoryOpen(true); };

  // El historial se lee siempre del dato actual
  const liveHistoryAccess = useMemo(() => {
    if (!historyAccess) return null;
    for (const c of clients) {
      const f = c.accesses.find(x => x.id === historyAccess.id);
      if (f) return f;
    }
    return historyAccess;
  }, [clients, historyAccess]);

  // ───────────────────────── Render ─────────────────────────
  return (
    <Box sx={{ bgcolor: 'background.default', minHeight: '100vh', pb: 10 }}>
      {/* ── Cabecera: igual que las demás pantallas del dashboard, fija al hacer scroll ── */}
      <Box
        sx={{
          position: 'sticky',
          top: 'calc(var(--topbar-h, 0px) + env(safe-area-inset-top, 0px))',
          zIndex: 10,
          bgcolor: 'background.default',
          pt: { xs: 1.5, md: 0 },
          pb: 1.5
        }}
      >
        <Box sx={{ maxWidth: 1000, mx: 'auto', px: { xs: 1.5, md: 0 } }}>
          <Stack direction="row" alignItems="center" spacing={1.5} sx={{ mb: 1.5 }}>
            <Box
              sx={{
                width: 40, height: 40, borderRadius: '10px', bgcolor: 'primary.main', flexShrink: 0,
                display: 'flex', alignItems: 'center', justifyContent: 'center'
              }}
            >
              <Lock size={20} color="#fff" />
            </Box>
            <Box sx={{ flexGrow: 1, minWidth: 0 }}>
              <Typography sx={{ fontSize: 18, fontWeight: 600, lineHeight: 1.2, color: 'text.primary' }}>
                Accesos
              </Typography>
              <Typography sx={{ fontSize: 12, color: 'text.secondary', mt: 0.25 }}>
                {filteredClients.length} {filteredClients.length === 1 ? 'cliente' : 'clientes'} · {totalAccesses} {totalAccesses === 1 ? 'acceso' : 'accesos'}
              </Typography>
            </Box>
            <Button
              variant="contained"
              startIcon={<Plus size={16} />}
              onClick={openNewClient}
              sx={{ display: { xs: 'none', sm: 'inline-flex' }, height: 36, px: 2 }}
            >
              Nuevo cliente
            </Button>
          </Stack>

          <TextField
            fullWidth
            size="small"
            placeholder="Buscar cliente, dispositivo, usuario, IP o serial..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            sx={{
              '& .MuiOutlinedInput-root': {
                bgcolor: '#fff',
                borderRadius: '8px',
                fontSize: { xs: 16, sm: 14 },
                '& fieldset': { borderColor: '#CBD5E1' },
                '&:hover fieldset': { borderColor: '#94A3B8' },
                '&.Mui-focused fieldset': { borderColor: 'primary.main', borderWidth: 1 },
                '&.Mui-focused': { boxShadow: '0 0 0 3px rgba(26,86,219,.12)' }
              }
            }}
            InputProps={{
              startAdornment: (
                <InputAdornment position="start">
                  <Search size={17} color="#94A3B8" />
                </InputAdornment>
              ),
              endAdornment: searchTerm && (
                <InputAdornment position="end">
                  <IconButton size="small" onClick={() => setSearchTerm('')} aria-label="Limpiar búsqueda">
                    <X size={16} />
                  </IconButton>
                </InputAdornment>
              )
            }}
          />
        </Box>
      </Box>

      {/* ── Lista agrupada por cliente ── */}
      <Box sx={{ maxWidth: 1000, mx: 'auto', px: { xs: 1.5, md: 0 }, pt: 0.5 }}>
        {pagedClients.length === 0 && (
          <Box
            sx={{
              textAlign: 'center', py: 8, color: 'text.secondary',
              bgcolor: '#fff', border: '1px dashed #CBD5E1', borderRadius: '12px'
            }}
          >
            <Search size={36} style={{ opacity: 0.4, marginBottom: 12 }} />
            <Typography sx={{ fontWeight: 600, color: 'text.primary' }}>No se encontraron resultados</Typography>
            <Typography variant="body2">Intenta con otra palabra o agrega un nuevo cliente.</Typography>
          </Box>
        )}

        {pagedClients.map((clientEntry) => {
          const isOpen = expanded.has(clientEntry.id);
          const color = colorForName(clientEntry.client);
          return (
            <Paper
              key={clientEntry.id}
              elevation={0}
              sx={{
                mb: 1.25,
                border: '1px solid',
                borderColor: isOpen ? '#BFDBFE' : '#E5E7EB',
                borderRadius: '12px',
                overflow: 'hidden',
                bgcolor: 'background.paper',
                transition: 'border-color .15s'
              }}
            >
              <ListItemButton onClick={() => toggleExpanded(clientEntry.id)} sx={{ py: 1.25, px: 1.75 }}>
                <Box
                  sx={{
                    width: 40, height: 40, borderRadius: '10px', mr: 1.5, flexShrink: 0,
                    bgcolor: `${color}1A`, color,
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    fontSize: '0.8rem', fontWeight: 700
                  }}
                >
                  {initialsForName(clientEntry.client)}
                </Box>
                <ListItemText
                  primary={clientEntry.client}
                  secondary={`${clientEntry.accesses.length} ${clientEntry.accesses.length === 1 ? 'acceso' : 'accesos'}`}
                  primaryTypographyProps={{ fontWeight: 600, fontSize: '0.95rem', noWrap: true }}
                  secondaryTypographyProps={{ fontSize: '0.8rem' }}
                />
                <IconButton
                  size="small"
                  onClick={(e) => { e.stopPropagation(); openQuickAdd(clientEntry); }}
                  sx={{ mr: 0.5, color: 'text.secondary' }}
                  title="Añadir equipo"
                >
                  <Plus size={18} />
                </IconButton>
                {isOpen ? <ChevronDown size={20} color="#9CA3AF" /> : <ChevronRight size={20} color="#9CA3AF" />}
              </ListItemButton>

              <Collapse in={isOpen} timeout={150} unmountOnExit>
                <Divider />
                <Box
                  sx={{
                    p: 1.5,
                    display: 'grid',
                    gap: 1.25,
                    gridTemplateColumns: { xs: '1fr', md: 'repeat(2, minmax(0, 1fr))' }
                  }}
                >
                  {clientEntry.accesses.map((access) => (
                    <AccessCard
                      key={access.id}
                      client={clientEntry.client}
                      access={access}
                      onCopy={copy}
                      onMenu={(e) => openMenu(e, clientEntry, access)}
                    />
                  ))}
                </Box>
              </Collapse>
            </Paper>
          );
        })}

        {totalPages > 1 && (
          <Stack alignItems="center" sx={{ mt: 2 }}>
            <Pagination
              count={totalPages}
              page={currentPage}
              onChange={(_, v) => setCurrentPage(v)}
              color="primary"
              size={isMobile ? 'small' : 'medium'}
            />
          </Stack>
        )}
      </Box>

      {/* ── Agregar cliente (solo celular; en escritorio está el botón de la cabecera) ── */}
      <Fab
        color="primary"
        onClick={openNewClient}
        sx={{ position: 'fixed', bottom: 24, right: 24, display: { xs: 'flex', sm: 'none' } }}
        aria-label="Agregar cliente"
      >
        <Plus size={24} />
      </Fab>

      {/* ── Menú por acceso ── */}
      <Menu anchorEl={menuAnchor} open={!!menuAnchor} onClose={closeMenu}>
        <MenuItem onClick={() => { openHistory(menuAccess); closeMenu(); }}>
          <History size={16} style={{ marginRight: 10 }} /> Ver historial
        </MenuItem>
        <MenuItem onClick={() => { openEditClient(menuClient); closeMenu(); }}>
          <Edit size={16} style={{ marginRight: 10 }} /> Editar cliente
        </MenuItem>
        <Divider />
        <MenuItem
          onClick={() => { deleteAccess(menuClient.id, menuAccess.id); closeMenu(); }}
          sx={{ color: 'error.main' }}
        >
          <Trash2 size={16} style={{ marginRight: 10 }} /> Eliminar acceso
        </MenuItem>
      </Menu>

      {/* ── Crear / editar cliente ── */}
      <Dialog open={isModalOpen} onClose={closeModal} fullScreen={isMobile} fullWidth maxWidth="sm">
        <DialogTitle sx={{ display: 'flex', alignItems: 'center', gap: 1, fontSize: '1.05rem', fontWeight: 600 }}>
          {isMobile && (
            <IconButton edge="start" onClick={closeModal} sx={{ mr: 0.5 }}>
              <X size={20} />
            </IconButton>
          )}
          {editClientId ? 'Editar cliente' : 'Agregar nuevo cliente'}
          {!isMobile && (
            <IconButton onClick={closeModal} sx={{ ml: 'auto' }}>
              <X size={20} />
            </IconButton>
          )}
        </DialogTitle>
        <DialogContent dividers>
          <TextField
            fullWidth
            label="Nombre del cliente"
            placeholder="Ej. King Real Security"
            value={formClient}
            onChange={(e) => setFormClient(e.target.value)}
            sx={{ mb: 3, mt: 0.5 }}
            autoFocus
          />
          <Typography variant="subtitle2" sx={{ mb: 1.5, fontWeight: 700 }}>
            Dispositivos / accesos
          </Typography>
          <Stack spacing={2}>
            {formAccesses.map((access, index) => (
              <Paper key={access.id} variant="outlined" sx={{ p: 2, borderRadius: '10px', position: 'relative', bgcolor: '#F8FAFC' }}>
                {formAccesses.length > 1 && (
                  <IconButton
                    size="small"
                    onClick={() => removeFormAccessRow(index)}
                    sx={{ position: 'absolute', top: 8, right: 8, bgcolor: '#FEE2E2', '&:hover': { bgcolor: '#FECACA' } }}
                  >
                    <X size={14} color="#DC2626" />
                  </IconButton>
                )}
                <Stack spacing={1.5}>
                  <TextField
                    fullWidth size="small" label="Dispositivo / acceso" placeholder="Ej. DVR Hikvision"
                    value={access.device} onChange={(e) => updateFormAccess(index, 'device', e.target.value)}
                    sx={{ bgcolor: '#fff' }}
                  />
                  <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5}>
                    <TextField
                      fullWidth size="small" label="Usuario / correo" placeholder="admin / correo@..."
                      value={access.user} onChange={(e) => updateFormAccess(index, 'user', e.target.value)}
                      sx={{ bgcolor: '#fff' }}
                    />
                    <TextField
                      fullWidth size="small" label="Contraseña" placeholder="Contraseña"
                      value={access.password} onChange={(e) => updateFormAccess(index, 'password', e.target.value)}
                      sx={{ bgcolor: '#fff' }}
                    />
                  </Stack>
                  <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5}>
                    <TextField
                      fullWidth size="small" label="Correo Gmail (opcional)" placeholder="Solo si aplica"
                      value={access.gmail} onChange={(e) => updateFormAccess(index, 'gmail', e.target.value)}
                      sx={{ bgcolor: '#fff' }}
                    />
                    <TextField
                      fullWidth size="small" label="Clave Gmail (opcional)" placeholder="Solo si aplica"
                      value={access.gmailPassword} onChange={(e) => updateFormAccess(index, 'gmailPassword', e.target.value)}
                      sx={{ bgcolor: '#fff' }}
                    />
                  </Stack>
                  <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5}>
                    <TextField
                      fullWidth size="small" label="IP (opcional)" placeholder="192.168.1.1"
                      value={access.ip} onChange={(e) => updateFormAccess(index, 'ip', e.target.value)}
                      sx={{ bgcolor: '#fff' }}
                    />
                    <TextField
                      fullWidth size="small" label="Serial (opcional)" placeholder="N° de serie"
                      value={access.serial} onChange={(e) => updateFormAccess(index, 'serial', e.target.value)}
                      sx={{ bgcolor: '#fff' }}
                    />
                  </Stack>
                  <TextField
                    fullWidth size="small" label="Nota (opcional)"
                    value={access.note} onChange={(e) => updateFormAccess(index, 'note', e.target.value)}
                    sx={{ bgcolor: '#fff' }}
                  />
                </Stack>
              </Paper>
            ))}
          </Stack>
          <Button
            fullWidth
            onClick={addFormAccessRow}
            startIcon={<Plus size={18} />}
            sx={{ mt: 2, py: 1.1, border: '1px dashed #93C5FD', borderRadius: '8px', bgcolor: '#F8FBFF' }}
          >
            Agregar otro dispositivo
          </Button>

          {editClientId && (
            <Button
              fullWidth
              onClick={() => { const id = editClientId; closeModal(); deleteClient(id); }}
              startIcon={<Trash2 size={16} />}
              sx={{ mt: 3, color: 'error.main', bgcolor: '#FEE2E2', '&:hover': { bgcolor: '#FECACA' } }}
            >
              Eliminar cliente completo
            </Button>
          )}
        </DialogContent>
        <DialogActions sx={{ p: 2 }}>
          <Button onClick={closeModal} color="inherit">Cancelar</Button>
          <Button variant="contained" onClick={saveClient} disabled={!isFormValid}>
            {editClientId ? 'Guardar cambios' : 'Guardar cliente'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* ── Historial ── */}
      <Dialog open={isHistoryOpen} onClose={() => setIsHistoryOpen(false)} fullWidth maxWidth="xs">
        <DialogTitle sx={{ display: 'flex', alignItems: 'center', gap: 1, fontSize: '1.05rem', fontWeight: 600 }}>
          <History size={20} /> Historial de cambios
        </DialogTitle>
        <DialogContent dividers>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            Contraseñas anteriores de <strong>{liveHistoryAccess?.device}</strong>
          </Typography>
          {liveHistoryAccess?.history?.length > 0 ? (
            <Stack spacing={1}>
              {liveHistoryAccess.history.map((h, index) => (
                <Box key={index} sx={{ border: '1px solid #E5E7EB', borderRadius: '10px', p: 1.2, bgcolor: '#F8FAFC' }}>
                  <Stack direction="row" alignItems="center" spacing={0.75} sx={{ mb: 0.25 }}>
                    <Clock size={14} color="#9CA3AF" />
                    <Typography variant="caption" color="text.secondary">{h.date}</Typography>
                  </Stack>
                  <CopyLine label="Contraseña" value={h.password} secret onCopy={copy} />
                  <CopyLine label="Clave Gmail" value={h.gmailPassword} secret onCopy={copy} />
                  {!h.password && !h.gmailPassword && (
                    <Typography variant="body2" color="text.secondary">(vacía)</Typography>
                  )}
                </Box>
              ))}
            </Stack>
          ) : (
            <Box sx={{ textAlign: 'center', py: 4, color: 'text.secondary', border: '1px dashed #D1D5DB', borderRadius: '10px' }}>
              <History size={28} style={{ opacity: 0.4, marginBottom: 6 }} />
              <Typography variant="body2">Aún no hay cambios registrados.</Typography>
            </Box>
          )}
        </DialogContent>
        <DialogActions sx={{ p: 2 }}>
          <Button fullWidth variant="outlined" onClick={() => setIsHistoryOpen(false)}>Cerrar</Button>
        </DialogActions>
      </Dialog>

      {/* ── Aviso (mismo estilo oscuro que los demás avisos del dashboard) ── */}
      <Snackbar
        open={snackbar.open}
        autoHideDuration={1800}
        onClose={() => setSnackbar(s => ({ ...s, open: false }))}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
      >
        <Alert
          severity={snackbar.severity}
          variant="filled"
          icon={snackbar.severity === 'success' ? <Check size={16} color="#4ADE80" /> : undefined}
          sx={{
            borderRadius: '10px',
            fontSize: 13,
            fontWeight: 500,
            alignItems: 'center',
            ...(snackbar.severity === 'success' ? { bgcolor: '#111827', color: '#fff' } : {})
          }}
        >
          {snackbar.message}
        </Alert>
      </Snackbar>
    </Box>
  );
}

export default function Password() {
  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <PasswordApp />
    </ThemeProvider>
  );
}