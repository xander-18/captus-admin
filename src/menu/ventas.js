import { ShoppingCart, FileText, Receipt, Boxes,DollarSign } from 'lucide-react';

const ventas = {
  label: 'Ventas',
  icon: ShoppingCart,
  children: [
    { to: '/analisis', icon: FileText, label: 'Anailisis Comercial' },
    { to: '/cotizaciones', icon: FileText, label: 'Cotizaciones' },
    { to: '/cobrar',       icon: DollarSign,  label: 'Cuentas por cobrar' },
  ],
};
  
export default ventas;