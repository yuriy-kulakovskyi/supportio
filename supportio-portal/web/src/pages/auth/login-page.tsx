import { buildLoginUrl } from '@shared/config/alt-auth';
import { primaryButton } from '@shared/ui/button';
import { PhoneIcon, ShieldIcon } from '@shared/ui/icons';
import { IconBadge, StatusScreen } from '@shared/ui/status-screen';

export function LoginPage() {
  const loginUrl = buildLoginUrl();

  return (
    <StatusScreen
      icon={
        <IconBadge>
          <PhoneIcon size={22} />
        </IconBadge>
      }
      title="Welcome to Supportio"
    >
      <p className="mt-2 text-sm leading-6 text-muted">
        Sign in to manage your AI phone support.
      </p>
      {loginUrl ? (
        <a className={`${primaryButton} mt-7 w-full`} href={loginUrl}>
          Continue with Alternative Auth
        </a>
      ) : (
        <p
          className="mt-7 rounded-lg border border-warning/20 bg-warning-soft p-3 text-left text-[13px] leading-5 text-warning"
          role="alert"
        >
          Sign-in is not configured.
        </p>
      )}
      <p className="mt-5 flex items-center justify-center gap-1.5 text-xs text-muted">
        <ShieldIcon size={14} />
        Secure sign-in powered by Alternative Auth
      </p>
    </StatusScreen>
  );
}
