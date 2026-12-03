import { PROVIDER_LABELS } from '../lib/format';
import { Icon } from './Icon';

const icons = { EMAIL: 'email', DISCORD: 'discord', TELEGRAM: 'telegram' } as const;

export function ProviderIcon({ provider }: { provider: string }) {
  return <Icon name={icons[provider as keyof typeof icons] ?? 'chats'} size={15} title={PROVIDER_LABELS[provider] ?? provider} />;
}
