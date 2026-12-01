import { useSearchParams } from 'react-router-dom';
import { useAccounts } from '../hooks/useAccounts';
import {
  useDiscordConnect,
  useDiscordGuilds,
  useDiscordRefresh,
} from '../hooks/useDiscord';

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
    <section className="rounded-xl border border-slate-800 bg-slate-900 p-5">
      <h2 className="mb-1 text-sm font-medium text-slate-300">Discord</h2>
      <p className="mb-4 text-xs text-slate-500">
        Вход через Discord OAuth2. Сообщения читает и отправляет бот
        приложения — работать будут каналы серверов, куда вы его пригласите.
      </p>

      {oauthResult === 'ok' && (
        <div className="mb-3 rounded-lg border border-emerald-800 bg-emerald-950/50 px-3 py-2 text-sm text-emerald-300">
          Discord подключён. Пригласите бота на нужные серверы ниже.
        </div>
      )}
      {oauthResult === 'error' && (
        <div className="mb-3 rounded-lg border border-red-800 bg-red-950/50 px-3 py-2 text-sm text-red-300">
          Не удалось подключить Discord. Попробуйте ещё раз.
        </div>
      )}

      {!discordAccount ? (
        <button
          onClick={() => connect.mutate()}
          disabled={connect.isPending}
          className="w-full rounded-lg bg-[#5865F2] px-3 py-2 text-sm font-medium text-white transition hover:bg-[#4752c4] disabled:opacity-50"
        >
          {connect.isPending ? 'Готовим ссылку…' : 'Подключить Discord'}
        </button>
      ) : (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-sm text-slate-100">
                {discordAccount.label}
              </div>
              <div className="text-xs text-slate-500">
                {discordAccount.status === 'CONNECTED'
                  ? 'Подключён'
                  : discordAccount.status}
              </div>
            </div>
            <button
              onClick={() => refresh.mutate()}
              disabled={refresh.isPending}
              className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-300 transition hover:border-slate-500"
            >
              {refresh.isPending ? 'Обновляем…' : 'Обновить серверы'}
            </button>
          </div>

          {guildsLoading && (
            <div className="text-xs text-slate-500">
              Загружаем список серверов…
            </div>
          )}

          {guilds && !guilds.botReady && (
            <div className="rounded-lg border border-amber-800 bg-amber-950/40 px-3 py-2 text-xs text-amber-300">
              Бот ещё подключается к Discord — обновите страницу через минуту.
            </div>
          )}

          {guilds && guilds.connected.length > 0 && (
            <div>
              <div className="mb-1 text-xs text-slate-400">
                Серверы с ботом:
              </div>
              <div className="flex flex-wrap gap-1.5">
                {guilds.connected.map((g) => (
                  <span
                    key={g.id}
                    className="rounded-md bg-slate-800 px-2 py-1 text-xs text-slate-200"
                  >
                    {g.name}
                  </span>
                ))}
              </div>
            </div>
          )}

          {guilds && guilds.missing.length > 0 && (
            <div className="rounded-lg border border-slate-700 bg-slate-800/50 p-3">
              <div className="mb-2 text-xs text-slate-300">
                Пригласите бота на эти серверы, чтобы видеть их каналы:
              </div>
              <ul className="space-y-1.5">
                {guilds.missing.map((g) => (
                  <li key={g.id} className="flex items-center justify-between gap-2">
                    <span className="truncate text-xs text-slate-400">
                      {g.name}
                    </span>
                    <a
                      href={g.inviteUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="shrink-0 rounded-md bg-[#5865F2] px-2 py-1 text-xs font-medium text-white transition hover:bg-[#4752c4]"
                    >
                      Пригласить
                    </a>
                  </li>
                ))}
              </ul>
              <div className="mt-2 text-[11px] text-slate-500">
                После приглашения нажмите «Обновить серверы».
              </div>
            </div>
          )}

          {guilds &&
            guilds.botReady &&
            guilds.connected.length === 0 &&
            guilds.missing.length === 0 && (
              <div className="text-xs text-slate-500">
                Не найдено серверов. Создайте сервер в Discord и нажмите
                «Обновить серверы».
              </div>
            )}
        </div>
      )}
    </section>
  );
}
