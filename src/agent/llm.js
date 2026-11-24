'use strict';
// Adapter over Forge LLMs (@forge/llm). The harness only needs chat({messages, tools, tool_choice}).
// The model is picked at runtime from the models this installation may use, preferring an active Sonnet.

const PREFERRED_CLASSES = ['sonnet', 'opus', 'haiku'];

let cachedModel = null;

async function pickModel(forgeLlm) {
  if (cachedModel) return cachedModel;
  const { models = [] } = await forgeLlm.list();
  const active = models.filter((m) => m.status !== 'deprecated');
  for (const cls of PREFERRED_CLASSES) {
    const m = active.find((x) => x.class === cls || String(x.model).includes(cls));
    if (m) return (cachedModel = m.model);
  }
  if (active[0]) return (cachedModel = active[0].model);
  throw new Error('No Forge LLM model is available to this app.');
}

/** Returns an llm for the harness, or null when Forge LLMs is not available on this site. */
function createForgeLlm({ maxTokens = 1500, temperature = 0.2 } = {}) {
  let forgeLlm;
  try {
    forgeLlm = require('@forge/llm');
  } catch (e) {
    return null;
  }
  return {
    async chat({ messages, tools, tool_choice }) {
      const model = await pickModel(forgeLlm);
      const res = await forgeLlm.chat({
        model,
        messages: messages.map((m) => {
          const out = { role: m.role, content: m.content };
          if (m.tool_calls) out.tool_calls = m.tool_calls;
          if (m.tool_call_id) out.tool_call_id = m.tool_call_id;
          if (m.name && m.role === 'tool') out.name = m.name;
          return out;
        }),
        tools,
        tool_choice,
        temperature,
        max_completion_tokens: maxTokens,
      });
      const choice = (res.choices || [])[0] || {};
      return { message: choice.message || { role: 'assistant', content: '' }, usage: res.usage || {} };
    },
  };
}

module.exports = { createForgeLlm };
