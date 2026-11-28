import { Shield, LayoutGrid, KeyRound, UserCog, User } from 'lucide-react';

const ventas = {
  label: 'Ventas',
  icon: Shield,
  children: [
    { to: '/cotizaciones',     icon: LayoutGrid, label: 'Cotizaciones' },
    { to: '/cobrar',     icon: LayoutGrid, label: 'Cuentas por cobrar' },
    { to: '/almacen',     icon: LayoutGrid, label: 'Inventario' },
  ],
};

export default ventas;