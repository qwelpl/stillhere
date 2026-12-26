# Submission kit

Nothing here has been submitted anywhere. Code started 2026-12-16. Everything under the Devpost heading is written to paste as is, with no colons, semicolons or em dashes.

## NeuroAI Hackathon checklist

- Open to high school students, solo entries allowed, earlier and in-progress projects allowed.
- Deadline December 27, 2026, 8.45 pm PST (11.45 pm EST). Winners December 31.
- Devpost terms ask for a parent or guardian's consent for anyone under the age of majority.
- The rules ask that every third-party resource, dataset, library and AI tool is acknowledged (see Built with and Acknowledgements below), and that the entrant can explain the project. Read the "How it decides" page in the app until you can explain the test without notes.
- Judged on creativity, relevance to neuroscience and AI, scientific and technical understanding, potential impact and quality of presentation.

## Devpost

### Tagline

A phone test that shows whether someone who looks unresponsive is following commands, with a false alarm rate it can state.

### Inspiration

About one in four people who look completely unresponsive after a brain injury can still follow commands in their head (Bodien and colleagues, NEJM 2024). Families are often asked to make decisions about life support in the first days, based on bedside exams that miss these people. In 2025 a team at Stony Brook showed that a camera can pick up tiny facial movements to command days before clinicians notice them (SeeMe, Communications Medicine 2025). Their setup used a lab camera, and the call on what counts as a response was left to human raters, who agreed with each other at a kappa of only 0.44. We wanted the same test on any phone, with a yes or no that comes with an honest chance of being wrong.

### The neuroscience

Following a spoken command takes a chain of brain processes. You hear the words, understand them, hold the instruction in mind, decide to act and send a signal to the muscles. In cognitive motor dissociation the chain works almost to the end, but the patient shows no response that a bedside exam can see. Bodien and colleagues found it in 60 of 241 patients with no bedside response (25%), by asking them to imagine movements during fMRI or EEG and looking for the matching brain activity. Those tests need an MRI scanner or research EEG and expert analysis. SeeMe showed a second way in, which is that the motor signal sometimes still reaches the face as a movement too small for the eye. Stillhere looks for that last trace of the chain with a phone camera.

This also shapes how it decides. A voluntary response to a command should come at a fairly steady delay after the words, and repeat on most commands, while breathing and reflex twitches do not line up with the commands at all. The whole test is built on that difference.

### What it does

You prop a phone at the bedside. Stillhere waits through 20 seconds of quiet, then says a command such as "Open your mouth" or "Squeeze my hand" eight times on an irregular schedule, in the phone's voice or in a recorded family member's voice. It measures movement in every part of the picture and then answers one question. Did movement follow the command more closely than it follows random moments in the same recording?

The answer comes with a p value that is corrected for looking everywhere at once, a heat map of where the movement happened, and a trace for each command. A control mode mutes the commands so you can see a "no" on the same person. A second screen, "Can you see it?", plays a computer-drawn face (not a real person) with breathing, camera shake and random twitches. In some clips a tiny movement was added after some commands. You guess first, then the app answers, circles where the movement was and replays it four times bigger. In one clip a patch by the eye moves 0.31% of the picture width and the app says yes with p = 0.002. It misses a 0.16% movement in another clip and says no to both clips with nothing added.

### How we built it

It is plain JavaScript with no build step, and everything runs on the phone. Nothing is uploaded.

1. Motion. Each frame is split into 12 pixel blocks. Each block gets a Lucas Kanade displacement against the frame one second earlier, after the shift of the whole picture is removed, so a moved phone or a drifting head does not count.
2. Where to look (AI). A pretrained person detector (EfficientDet Lite0 through MediaPipe) finds the patient, and only blocks on the patient are tested.
3. What a response looks like (AI). The displacement vectors after each command are averaged across commands, so a repeated movement survives and random twitching cancels. Each moment after the command is then weighted by how much it tends to look like a response. Those weights were learned with logistic regression on recordings of five infants and checked on five others.
4. The decision (statistics). The whole command schedule is slid to every other position in the same recording and scored again. Breathing, startles and the ventilator stay in those shifted copies, just not lined up with the commands. Taking the best block each time keeps the false alarm rate at 5% however many blocks there are. The learned parts can only change how strong the evidence is, never how often it says yes by chance.

### How we tested it

We used AIR-400, 275 one minute videos of sleeping infants, as recordings where nobody is responding to anything. Any "yes" on a random command schedule is therefore a false alarm. To measure sensitivity we warped a small patch of the picture after 70% of the commands, about the size of a lip twitch. Everything was tuned on subjects 1 to 5 and reported on subjects 6 to 10.

On the held out subjects, across 540 runs with no response, Stillhere said "yes" 5.0% of the time. A per block t test said yes 78.0% of the time, and an automated version of the human rater rule said yes 11.9% of the time. With the rater rule tuned to a similar false alarm rate (6.3%), it caught a 0.5 pixel movement 17.0% of the time. Stillhere caught the same movement 66.7% of the time. That movement is 0.16% of the picture width.

The learned response weights brought false alarms from 5.2% down to 3.0% in a separate held out run, while catching 56.3% of 0.3 pixel movements against 53.0% before.

We also tested the person detector with someone else in the picture who moves after each command, the way a nurse or parent might react to the voice. Testing the whole frame, that bystander produced a false "yes" 80.4% of the time. Testing only the person the detector found, it was 6.7%, and the patient's own small movements were still caught 68.5% of the time (270 runs each).

### Challenges

Our first version estimated each block's spread from the shifted copies themselves. On pure noise it said "yes" 14% to 18% of the time instead of 5%, because the shifted copies are few and strongly correlated. Scaling each block by a number that does not change with the shift fixed it, and a check on 200 simulated recordings now holds at 5%.

The person detector found the infants in all 275 clips, but often with low confidence (0.2 to 0.6) because they are asleep under blankets. We kept the threshold low, and the app draws the box so the user can check it is on the patient.

### Accomplishments

A false alarm rate that holds on real recordings it never saw, and that it states on every result. Nearly four times the sensitivity of the tuned rater rule at a matched false alarm rate.

### What we learned

Most of the work in a medical test is in being sure about the case where nobody moves. Small trained models are most useful when a statistical test sits around them and keeps them honest.

### What's next

Recording with consent in a neuro ICU, next to the standard bedside exam, to measure sensitivity on real patients. Testing with adults, who were not in the benchmark. Letting the user pick which person is the patient when the detector finds more than one.

### Built with

JavaScript, HTML canvas, Web Speech API, MediaPipe Tasks Vision, EfficientDet Lite0, Node.js, ffmpeg

### Acknowledgements

- AIR-400 infant respiration dataset, used only for testing and for fitting the response weights.
- MediaPipe Tasks Vision (Google, Apache 2.0) and the EfficientDet Lite0 COCO model, for person detection.
- Bodien and colleagues, NEJM 2024, and Cheng and colleagues (SeeMe), Communications Medicine 2025, for the clinical background.
- The demo video narration is a computer voice, Kokoro 82M (open source, Apache 2.0), run on a laptop through sherpa-onnx.
- Claude, an AI assistant from Anthropic, helped come up with the idea and wrote most of the code and this text. Every number here comes from running the code in this repository.

## Demo video

docs/video/stillhere-demo-voice.mp4 (no dataset footage, Kokoro voice, for posting online), narration in docs/video/script-natural.txt (read-aloud copy in docs/video/read-aloud.md).
