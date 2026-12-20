import { Navigate, Outlet } from 'react-router-dom';
import Loading from './Loading';
import { useSupabaseAuth } from '@/hooks/use-supabase-auth';

export default function RequireSession() {
  const { user, isLoadingSession } = useSupabaseAuth();
  if (isLoadingSession) return <Loading />;
  return user ? <Outlet key={user.id} /> : <Navigate replace to="/login" />;
}
