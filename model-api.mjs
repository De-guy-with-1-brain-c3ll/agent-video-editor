export async function requestEdit({
  model, effort, apiKey, prompt, images, schema, onProgress, fetchResponse = fetch,
}) {
  const response = await fetchResponse('https://api.openai.com/v1/responses', {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(15 * 60 * 1000),
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model, store: false, stream: true,
      ...(effort === 'default' ? {} : { reasoning: { effort } }),
      input: [{ role: 'user', content: [
        { type: 'input_text', text: prompt },
        ...images.map(image_url => ({ type: 'input_image', image_url, detail: 'auto' })),
      ] }],
      text: { format: { type: 'json_schema', name: 'editor_action', strict: true, schema } },
    }),
  });
  if (!response.ok) {
    if (response.status === 401 || response.status === 403) throw new Error('OpenAI rejected the API key or model access. Check Model settings.');
    if (response.status === 429) throw new Error('OpenAI reported a quota or rate limit for this key.');
    const problem = await response.json().catch(() => null);
    const code = problem?.error?.code;
    const hint = typeof code === 'string' && /^[a-z_]{1,60}$/.test(code) ? ` (${code})` : '';
    throw new Error(`OpenAI request failed: HTTP ${response.status}${hint}. Check the selected model and effort.`);
  }
  if (!response.body) throw new Error('OpenAI returned an empty response.');
  onProgress('OpenAI accepted the request.');
  const reader = response.body.pipeThrough(new TextDecoderStream());
  let pending = '';
  let outputSize = 0;
  let completed;
  for await (const chunk of reader) {
    pending += chunk;
    const lines = pending.split('\n');
    pending = lines.pop();
    for (const line of lines) {
      if (!line.startsWith('data:')) continue;
      const data = line.slice(5).trim();
      if (!data || data === '[DONE]') continue;
      const event = JSON.parse(data);
      if (event.type === 'response.output_text.delta') {
        outputSize += event.delta.length;
        onProgress('Receiving the edit plan.', outputSize);
      } else if (event.type === 'response.completed') {
        completed = event.response;
      } else if (['response.failed', 'response.incomplete', 'error'].includes(event.type)) {
        throw new Error('OpenAI could not complete the edit plan. Try a smaller request or a different model.');
      }
    }
  }
  const text = completed?.output?.flatMap(item => item.content ?? [])
    .filter(part => part.type === 'output_text').map(part => part.text).join('');
  if (!text) throw new Error('OpenAI did not return a usable edit plan.');
  return JSON.parse(text);
}
