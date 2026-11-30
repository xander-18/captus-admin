import { ShoppingCart, FileText, Receipt, Boxes,DollarSign } from 'lucide-react';

const ventas = {
  label: 'Ventas',
  icon: ShoppingCart,
  children: [
    { to: '/cotizaciones', icon: FileText, label: 'Cotizaciones' },
    { to: '/cobrar',       icon: DollarSign,  label: 'Cuentas por cobrar' },
    { to: '/almacen',      icon: Boxes,    label: 'Inventario' },
  ],
};

export default ventas;