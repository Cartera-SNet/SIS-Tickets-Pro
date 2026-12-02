import { ArrowLeftOutlined } from '@ant-design/icons';
import { Link } from 'react-router-dom';

export function ConfigSubnav({ actual }: { actual: string }) {
  return (
    <div className="config-subnav">
      <Link className="config-volver" to="/configuracion">
        <ArrowLeftOutlined /> Volver a configuración
      </Link>
      <span className="config-subnav-actual">{actual}</span>
    </div>
  );
}
