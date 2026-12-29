# Decisions

## Who uses this

**The customer.** If I want to cancel an order, a normal app sends me through a bunch of questions, forms and bot messages. If I only speak Hindi and the support is only in English, I can't even explain my problem. With Aria I just talk, in English, Hindi or Hinglish. It feels like a real call, so people are less likely to leave halfway.

**The support manager.** A manager can't listen to every call. The dashboard shows how many calls Aria handled, and every call gets a quality check, so they can see what to improve. On a bad day a tired agent can be rude or forget an instruction. Aria is built to stay polite and follow the manager's custom instructions, and she passes difficult calls to a person.

## Three choices I made

**1. Our own pipeline, not a ready-made platform.** Deepgram listens, Gemini thinks and Sarvam speaks. I have used Vapi before. It gives you everything at once, but I couldn't customise it the way I wanted, and I needed control over interruptions, silence and speed. Cost was the other reason: 100 calls on a paid platform is a good amount of money, while this runs almost free. The hard part was slow replies. Now about half come in 1.5 seconds or less in my own tests.

**2. A loop of AI models, not one model.** I had used the free Gemini API in other projects, so I knew its limits run out. If one model is slow, the next one is asked too, and if one has reached its limit, it is skipped. I rejected a single model because one limit could end a customer's call. The trade-off is that the backup models are not all equally good.

**3. A call quality score, not the other Section 4 options.** The whole reason for building Aria is a better customer experience. So every finished call is scored for true facts, following the rules, helping the customer and a smooth call, and the line that lost marks is quoted. My first version gave every call 100, even bad ones, because it only looked for false statements. So I added a second AI reviewer that judges only from the customer's side. If we can measure it, we can fix it. I rejected the outbound COD call and the second brand because they add more calls without telling us if the calls are any good.

## What the AI got wrong, and how I caught it

I caught these by calling Aria myself and reading the transcripts.

- **Main one: it garbled a correct number.** I said "double one seven seven", which was right, but the AI passed on the wrong digits and Aria rejected me. *Solved:* our code now reads the digits from the customer's own words too, and uses those if the AI's version doesn't match.
- **It invented products** we never gave it, like serums and moisturisers. *Solved:* a rule tells Aria she has no product list, so she says so and points to the website.
- **It answered my English "Hello" in Hinglish** and asked for order details. *Solved:* our code now answers a plain hello itself, without the AI.

## What would break first with 50 calls at once

The free Gemini limit. Our main model allows about 15 replies a minute, roughly 3 busy calls, so the app takes only 3 calls at a time. About 47 people would be told that Aria is busy. I haven't tested it with 50.

Next, I would cut the number of calls that need the AI. When all lines are busy, we ask one quick question: what is your issue? Common questions, like delivery charges, go to an FAQ page, with a button to talk to Aria anyway. Everyone else joins a priority queue, where cancellations and damaged products go first because they have a time limit.
