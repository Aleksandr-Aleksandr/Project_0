import { CleanGlass } from './CleanGlass';
import { useSearchParams } from 'react-router-dom';
import { useAccounts } from '../hooks/useAccounts';
import {
  useDiscordConnect,
  useDiscordGuilds,
  useDiscordRefresh,
} from '../hooks/useDiscord';

const DISCORD_BUTTON =
  'w-full rounded-xl btn-primary px-3 py-2.5 text-sm font-medium transition disabled:opacity-50';
const DISCORD_LINK =
  'shrink-0 rounded-full btn-primary px-2.5 py-1 text-xs font-medium text-fg transition';
const OK_CLASS =
  'mb-3 rounded-xl border material-success px-3 py-2 text-sm';
const ERROR_CLASS =
  'mb-3 rounded-xl border border-danger-fg/20 bg-danger-bg px-3 py-2 text-sm text-danger-fg';

/**
 * Секция Discord в настройках: подключение через OAuth2,
 * статус гильдий, invite-ссылки для серверов без бота.
 */
export function DiscordSettings() {
  const { data: accounts } = useAccounts();
  const discordAccount = accounts?.find((a) => a.provider === 'DISCORD');
  const connect = useDiscordConnect();
  const { data: guilds, isLoading: guildsLoading } = useDiscordGuilds(
    discordAccount?.id,
  );
  const refresh = useDiscordRefresh(discordAccount?.id);
  const [searchParams] = useSearchParams();
  const oauthResult = searchParams.get('discord');

  return (
    <CleanGlass as="section" className="rounded-3xl p-5">
      <h2 className="mb-1 text-sm font-semibold text-fg">Discord</h2>
      <p className="mb-4 text-xs leading-relaxed text-fg-muted">
        Вход через Discord OAuth2. Сообщения читает и отправляет бот
        приложения — работать будут каналы серверов, куда вы его пригласите.
      </p>

      {oauthResult === 'ok' && (
        <div className={OK_CLASS}>
          Discord подключён. Пригласите бота на нужные серверы ниже.
        </div>
      )}
      {oauthResult === 'error' && (
        <div className={ERROR_CLASS}>
          Не удалось подключить Discord. Попробуйте ещё раз.
        </div>
      )}

      {!discordAccount ? (
        <button
          onClick={() => connect.mutate()}
          disabled={connect.isPending}
          className={DISCORD_BUTTON}
        >
          {connect.isPending ? 'Готовим ссылку…' : 'Подключить Discord'}
        </button>
      ) : (
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="truncate text-sm font-medium text-fg">
                {discordAccount.label}
              </div>
              <div className="text-xs text-fg-muted">
                {discordAccount.status === 'CONNECTED'
                  ? 'Подключён'
                  : discordAccount.status}
              </div>
            </div>
            <button
              onClick={() => refresh.mutate()}
              disabled={refresh.isPending}
              className="btn-ghost shrink-0 rounded-full px-3 py-1.5 text-xs font-medium"
            >
              {refresh.isPending ? 'Обновляем…' : 'Обновить серверы'}
            </button>
          </div>

          {guildsLoading && (
            <div className="text-xs text-fg-muted">
              Загружаем список серверов…
            </div>
          )}

          {guilds && !guilds.botReady && (
            <div className="rounded-xl border material-warning px-3 py-2 text-xs">
              Бот ещё подключается к Discord — обновите страницу через минуту.
            </div>
          )}

          {guilds && guilds.connected.length > 0 && (
            <div>
              <div className="mb-1 text-xs text-fg-muted">
                Серверы с ботом:
              </div>
              <div className="flex flex-wrap gap-1.5">
                {guilds.connected.map((g) => (
                  <span
                    key={g.id}
                    className="rounded-full border border-divider bg-ghost px-2.5 py-1 text-xs text-fg"
                  >
                    {g.name}
                  </span>
                ))}
              </div>
            </div>
          )}

          {guilds && guilds.missing.length > 0 && (
            <div className="rounded-2xl border border-divider bg-ghost p-3">
              <div className="mb-2 text-xs text-fg-muted">
                Пригласите бота на эти серверы, чтобы видеть их каналы:
              </div>
              <ul className="space-y-1.5">
                {guilds.missing.map((g) => (
                  <li
                    key={g.id}
                    className="flex items-center justify-between gap-2"
                  >
                    <span className="truncate text-xs text-fg-muted">
                      {g.name}
                    </span>
                    <a
                      href={g.inviteUrl}
                      target="_blank"
                      rel="noreferrer"
                      className={DISCORD_LINK}
                    >
                      Пригласить
                    </a>
                  </li>
                ))}
              </ul>
              <div className="mt-2 text-[11px] text-fg-muted">
                После приглашения нажмите «Обновить серверы».
              </div>
            </div>
          )}

          {guilds &&
            guilds.botReady &&
            guilds.connected.length === 0 &&
            guilds.missing.length === 0 && (
              <div className="text-xs text-fg-muted">
                Не найдено серверов. Создайте сервер в Discord и нажмите
                «Обновить серверы».
              </div>
            )}
        </div>
      )}
    </CleanGlass>
  );
}
