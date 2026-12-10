import { LogOut } from 'lucide-react';
import { useState } from 'react';
import { Button, Icon } from '@/shared/ui';
import { useAuth } from '../useAuth';

/** An icon-only "Log out" button; `RequireAuth` then sends the user to /login. */
export function LogoutButton({ className }: { className?: string }) {
  const { logout } = useAuth();
  const [isPending, setIsPending] = useState(false);

  async function handleClick() {
    setIsPending(true);
    try {
      await logout();
    } finally {
      setIsPending(false);
    }
  }

  return (
    <Button
      variant="ghost"
      size="sm"
      aria-label="Log out"
      title="Log out"
      disabled={isPending}
      className={className}
      onClick={() => void handleClick()}
    >
      <Icon icon={LogOut} />
    </Button>
  );
}
