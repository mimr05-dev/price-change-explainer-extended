# Cost estimate

| | |
|---|---|
| Model | gpt-6-luna (comparison: gpt-5.6-luna, the previous generation) |
| Prices read | OpenAI model page https://developers.openai.com/api/docs/models/gpt-6-luna and pricing page https://developers.openai.com/api/docs/pricing, read 7 December 2026 |
| gpt-6-luna | USD 0.10 per million input tokens, USD 0.50 per million output tokens |
| gpt-5.6-luna | USD 0.20 per million input tokens, USD 1.20 per million output tokens |
| Run log | `logs/run_log.jsonl` (a copy of the `ai_calls` table rows), run on 7 December 2026: 6 evaluation questions with gpt-6-luna and 6 with gpt-5.6-luna, all answers accepted by the checks |

## Tokens per explanation
Only the items that change and their submissions are sent. Measured on the 6 evaluation questions: 660 to 970
characters of facts plus about 2,200 characters of system prompt, about **750 input tokens** for 1 to 2
submissions. A product with 10 submissions is about **2,000 input tokens**. The answer is about **400 visible
output tokens**; GPT-6 models also bill their hidden reasoning tokens as output, about 400 more with
`LLM_REASONING_EFFORT=low`, so **about 800 output tokens**.

## Cost (first estimate, made before the run)
| | gpt-6-luna | gpt-5.6-luna |
|---|---|---|
| One explanation (2,000 in, 800 out) | **USD 0.0006** (2,000 x 0.10/1M + 800 x 0.50/1M) | USD 0.0014 |
| A month, 500 explanations | **USD 0.30** | USD 0.68 |

Volume: 12 products, explanations asked mostly in the weeks after the year-end and mid-year price rounds; 500 a month
is a generous upper figure. The daily cap (`AI_DAILY_COST_CAP_USD=2`) stops any runaway use.

## Check against the run log
The 6 evaluation questions have 1 or 2 submissions each, so the fair estimate for them is the 1 to 2 submission
figure above: 750 input and 800 output tokens.

| Model | Questions | Avg tokens in | Avg tokens out | Avg cost (log) | Estimate (750 in, 800 out) | Gap |
|---|---|---|---|---|---|---|
| gpt-6-luna | 6 | 565 | 75 | USD 0.000094 | USD 0.00048 | -80% |
| gpt-5.6-luna | 6 | 565 | 80 | USD 0.000208 | USD 0.00111 | -81% |

The gap is above 20%, and almost all of it is output. I expected about 400 hidden reasoning tokens per answer, but
with `LLM_REASONING_EFFORT=low` and only one or two items to word, both models used almost none: the whole output,
reasoning included, was 52 to 100 tokens. Input was also 25% lower than estimated, because the system prompt is
shorter in tokens than my 4 characters per token rule gave.

**Revised estimate** from the measured figures: a product with 10 submissions is about 2,000 input tokens and, at
about 40 output tokens per submission, about 400 output tokens.

| | gpt-6-luna | gpt-5.6-luna |
|---|---|---|
| One explanation (2,000 in, 400 out) | **USD 0.0004** | USD 0.0009 |
| A month, 500 explanations | **USD 0.20** | USD 0.44 |

My first estimate was on the safe side, so the daily cap of USD 2 is more than 5,000 explanations a day.

## Failure and load
If the AI is slow (25 s), unavailable, over the cap or its answer fails the checks, procurement still gets the full
comparison and every supplier reason, built by code. Measured capacity: 20 concurrent users, worst p95 222 ms
([docs/capacity.md](../docs/capacity.md)); one small server serves the whole company.
