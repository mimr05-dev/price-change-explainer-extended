# Run log

`run_log.jsonl` gets one line per AI call made by `eval/run_eval.ts` (the running system keeps the same records in the `ai_calls` table, shown on the Administration page): time, product, model, prompt version, the full input, the raw output, tokens in and out, milliseconds, cost, whether the answer passed the checks, and any error. The key is never written. Run the evaluation with your own key to fill it.
