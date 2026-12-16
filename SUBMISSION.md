# Submission kit

Nothing here has been submitted anywhere. Code started 2026-12-16.

## Where it fits

| Event | Dates | Fit | Check before entering |
|---|---|---|---|
| NeuroAI Hackathon (Devpost, NeuroAI Initiative) | Dec 13 to Dec 27, 2026 (11:45 pm EST) | High school only, ages 13-18. Neuroscience + AI. Majority of the project must be built during the event; this one was started Dec 16. | Rules page (Devpost blocked automated reads); AI-assistance disclosure. |
| BR41N.IO Designers' Hackathon, BCI & Neurotech Spring School | Apr 24-25, 2027, online | Open to anyone; own-idea projects allowed. Neurotech judges. Prize $1,000 / 600 / 400 per category. | Whether code written before the event is allowed (not stated); age rules (not stated). |
| General under-18 hackathons with a health track | Jan-Feb 2027 | Same list as Tachy's (Syntax Hacks, unihacks, Teens in AI). | Don't enter the same event with both Tachy and Stillhere unless multiple entries are allowed. |

NeuroHack 2027 (CTU Prague, March) is three fixed EEG data challenges, so it doesn't fit this project.

## One line

A phone test that shows whether someone who looks unresponsive is following commands, with a false-alarm rate it can state.

## Devpost text

**Inspiration.** One in four people who look completely unresponsive after a brain injury can follow commands in their head (Bodien, NEJM 2024). Families are asked to make decisions about life support in the first days, based on bedside exams that miss them. A 2025 study (SeeMe, Stony Brook) showed that a camera catches tiny facial movements to command days before clinicians do, but it used a lab camera on a tripod and the decision about what counts as a response was left to raters who agreed with each other at kappa 0.44.

**What it does.** Prop a phone at the bedside. Stillhere gives 20 seconds of quiet, then says a command ("Open your mouth", "Squeeze your hand") eight times on an irregular schedule, in the phone's voice or a family member's recorded voice. It tracks every part of the picture, then answers one question: did movement follow the command more than it follows random moments in the same recording? The answer comes with a p-value corrected for looking everywhere at once, a heat map of where the movement was, and every command's trace.

**How we built it.** Plain JavaScript, no dependencies, runs entirely on the phone. Block-wise Lucas-Kanade motion against the frame a second earlier, after removing the shift of the whole picture. Displacement vectors are averaged across commands so a repeated movement survives and random twitching cancels. The decision is a circular-shift permutation test with a max statistic over blocks: the whole command schedule is slid to every other position in the same recording, so breathing and startles stay in the null exactly as they are.

**Benchmark.** 275 real one-minute baby-monitor clips (AIR-400) where nobody responds to anything. On the held-out half, Stillhere says "yes" 5.0% of the time, as promised; the obvious per-region t-test says yes 78% of the time and an automated version of the rater rule 11.9%. With small movements injected after some commands, at the same 5% false-alarm rate Stillhere catches a 0.5 px movement (0.16% of the picture width) 67% of the time against 17% for the tuned rater rule.

**Challenges.** Our first version estimated each region's scale from the shifted copies themselves and quietly gave 13% false alarms instead of 5% on pure noise. Scaling by a number that doesn't change with the shift fixed it.

**What's next.** Recording with consent in a neuro ICU, next to the clinical exam, to measure sensitivity on real patients.

## Demo (90 s)

1. (10 s) The statistic: one in four.
2. (30 s) Live: a teammate lies still, phone on a stand. Commands play; they make the smallest mouth movement they can. Result: yes, p shown, heat map on the mouth.
3. (20 s) Control run: same, commands muted. Result: no.
4. (20 s) "Can you see it?": a judge watches a clip and guesses; the app answers with p.
5. (10 s) The limit: not tested on patients yet; this is what we'd measure next.

## Disclosure

Built with help from an AI coding assistant. Say so wherever the rules ask.
