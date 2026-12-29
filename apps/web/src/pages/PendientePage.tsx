import { Button } from 'antd';
import { useNavigate } from 'react-router-dom';
import { api } from '../api/http';

export function PendientePage({ rechazada = false }: { rechazada?: boolean }) {
  const navigate = useNavigate();

  async function salir() {
    await api('/api/auth/logout', { method: 'POST' });
    navigate('/login');
  }

  return (
    <main className="login-panel">
      <h1>{rechazada ? 'Ingreso rechazado' : 'Ingreso pendiente'}</h1>
      <p>
        {rechazada
          ? 'Tu ingreso no fue aprobado. Habla con el administrador.'
          : 'Un administrador debe aprobar tu cuenta antes de usar la mesa.'}
      </p>
      <Button onClick={salir}>Cerrar sesión</Button>
    </main>
  );
}
