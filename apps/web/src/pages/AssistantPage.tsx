import { CleanGlass } from '../components/CleanGlass';
import { useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AssistantResponse } from '../components/AssistantResponse';
import { useAskAssistant } from '../hooks/useAssistant';
import { buildChatRows, useChats } from '../hooks/useChats';

export function AssistantPage() {
  const [params, setParams] = useSearchParams();
  const [question, setQuestion] = useState('');
  const { data: chats } = useChats();
  const chatId = params.get('chatId') ?? undefined;
  const contactId = params.get('contactId') ?? undefined;
  const selection = contactId ? `contact:${contactId}` : chatId ? `chat:${chatId}` : '';
  const scopes = buildChatRows(chats).map((row) => ({
    value: `${row.kind}:${row.id}`,
    title: row.title,
  }));

  function changeScope(value: string) {
    const [kind, id] = value.split(':');
    setParams(id ? { [kind === 'contact' ? 'contactId' : 'chatId']: id } : {}, { replace: true });
    ask.reset();
  }
  const ask = useAskAssistant();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (ask.isPending || question.trim().length < 2) return;
    ask.mutate({ question: question.trim(), chatId, contactId });
  }

  return (
    <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-6 pt-20 sm:px-6">
      <CleanGlass as="section" className="mx-auto max-w-2xl space-y-4 rounded-3xl p-4 text-fg sm:p-6">
        <h1 className="text-xl font-semibold">Спросить по переписке</h1>
        <form className="space-y-3" onSubmit={submit}>
          <label className="flex items-center gap-2 text-sm">
            Искать в
            <select
              className="field min-w-0 max-w-[70%] rounded-lg px-2 py-1"
              value={selection}
              disabled={ask.isPending}
              onChange={(event) => changeScope(event.target.value)}
            >
              <option value="">Все переписки</option>
              {selection && !scopes.some(({ value }) => selection === value) && (
                <option value={selection}>Текущая переписка</option>
              )}
              {scopes.map(({ value, title }) => <option key={value} value={value}>{title}</option>)}
            </select>
          </label>
          <textarea
            aria-label="Вопрос по переписке"
            className="field w-full resize-y rounded-xl p-3"
            placeholder="Например, на какую дату перенесли релиз?"
            rows={3}
            maxLength={500}
            value={question}
            disabled={ask.isPending}
            onChange={(event) => setQuestion(event.target.value)}
          />
          <button className="btn-primary" disabled={ask.isPending || question.trim().length < 2}>
            Спросить
          </button>
        </form>
        <AssistantResponse pending={ask.isPending} error={ask.error} data={ask.data} />
      </CleanGlass>
    </div>
  );
}
