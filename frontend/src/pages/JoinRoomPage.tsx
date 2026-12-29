import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { AlertCircle, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { joinRoomByCode } from '@/services/roomApi';

export function JoinRoomPage() {
  const { roomCode = '' } = useParams();
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    async function join() {
      try {
        const result = await joinRoomByCode(roomCode);
        if (mounted) {
          navigate(`/rooms/${encodeURIComponent(result.room.code)}`, { replace: true });
        }
      } catch (err) {
        if (mounted) {
          setError(err instanceof Error ? err.message : 'Unable to join this room.');
        }
      }
    }
    void join();
    return () => {
      mounted = false;
    };
  }, [roomCode, navigate]);

  return (
    <div className="mx-auto flex max-w-md items-center justify-center px-6 py-24">
      <Card className="w-full p-8 text-center">
        {error ? (
          <>
            <AlertCircle className="mx-auto mb-3 h-8 w-8 text-red-400" />
            <h1 className="text-xl font-semibold text-white">Could not join room</h1>
            <p className="mt-2 text-sm text-slate-400">{error}</p>
            <Button asChild className="mt-6 w-full">
              <Link to="/dashboard">Go to Dashboard</Link>
            </Button>
          </>
        ) : (
          <div className="flex flex-col items-center gap-3 py-4">
            <Loader2 className="h-6 w-6 animate-spin text-blue-400" />
            <p className="text-sm text-slate-300">Joining room {roomCode.toUpperCase()}...</p>
          </div>
        )}
      </Card>
    </div>
  );
}
