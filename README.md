# Prompt enhancer

Adds an **Enhance** button beside the model selector in the composer. Clicking it sends the current draft to the session's selected model and writes the rewritten prompt back into the composer.

- Use it when a rough request needs clearer goals, constraints, or acceptance criteria.
- The model keeps your intent and language; it does not invent new requirements.
- If you keep editing while it works, your edits win and the result is discarded.
- Uses the session's selected model and reasoning effort (falls back to the default model). Each click makes one extra model request that is not shown as a chat message.
- The button is disabled while the draft is empty or a message is being sent.
