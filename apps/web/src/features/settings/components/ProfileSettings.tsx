import { useResource } from '@/shared/hooks/useResource';
import { Button, CARD, Spinner } from '@/shared/ui';
import { classNames } from '@/shared/utils/classNames';
import { fetchMe } from '../api';
import { AvatarSettings } from './AvatarSettings';
import { ProfileForm } from './ProfileForm';

/** The Profile tab (spec 5.8): the avatar, then the display name and bio from `GET /me`. */
export function ProfileSettings() {
  const me = useResource(fetchMe);

  return (
    <div className={classNames(CARD, 'flex flex-col gap-6 p-6')}>
      <AvatarSettings />
      {me.status === 'loading' && (
        <div className="flex justify-center py-8">
          <Spinner label="Loading your profile" />
        </div>
      )}
      {me.status === 'error' && (
        <div className="flex flex-col items-center gap-3 py-8 text-center">
          <p className="text-ink-muted">Couldn&apos;t load your profile.</p>
          <Button variant="secondary" size="sm" onClick={me.retry}>
            Try again
          </Button>
        </div>
      )}
      {me.status === 'ready' && me.data && <ProfileForm me={me.data} />}
    </div>
  );
}
