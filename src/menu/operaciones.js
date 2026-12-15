import { Boxes } from 'lucide-react';
import { Settings, Wrench } from 'lucide-react';

const operaciones = {
  label: 'Operaciones',
  icon: Settings,
  children: [
    { to: '/herramientas', icon: Wrench, label: 'Herramientas' },
    { to: '/almacen',      icon: Boxes,    label: 'Inventario' },

  ],
};

export default operaciones;