# Stillhere demo narration, read-aloud version

One paragraph per slide, in order. Pause briefly between paragraphs.

About one in four people who look completely unresponsive after a brain injury can still follow commands in their head. Bedside exams miss most of them. And families are often asked to decide about life support in the first few days.

In 2025, a team at Stony Brook showed that a camera can catch tiny face movements to command, days before doctors notice. But they needed a lab camera, and human raters, who often disagreed about what counted.

So what is going on in the brain? Following a command is a chain. You hear the words, understand them, hold them in mind, decide to act, and then move. In cognitive motor dissociation, that chain works almost to the end. Brain scans found it in sixty of two hundred and forty-one patients who showed no response at the bedside. But those scans need an MRI scanner or research EEG. And whatever movement is left can be too small to see. Stillhere looks for that last trace, with a phone camera.

Stillhere runs the same kind of test on any phone. And it tells you how likely its answer is to be chance.

You prop the phone up at the bedside, pick a command, and press start.

After twenty seconds of quiet, it says the command on an irregular schedule. This is a replay of a real one-minute recording, with a small movement added after some of the commands. The footage is hidden, because it comes from a research dataset of infant videos.

Here, Stillhere says the movement followed the command, with a p value of 0.002. The heat map shows where it happened. And each line is one command, lined up on when it ended.

On a recording where nobody responded, it says no. And it explains that a no doesn't prove the person can't hear you.

There are two small AI models, and both run on the phone. A person detector finds the patient. A learned filter scores how much the movement after each command looks like a response. Then a permutation test slides the whole command schedule along the recording, hundreds of times. It only says yes if the real schedule beats ninety-five percent of the shifted ones. That keeps false alarms at five percent, no matter how the score was built.

We tested it on two hundred and seventy-five real videos where nobody was responding. On subjects it had never seen, it said yes five percent of the time, just as promised. A simple t test said yes seventy-eight percent of the time. At the same false alarm rate, Stillhere caught a half-pixel movement sixty-seven percent of the time. The tuned rater rule caught it seventeen percent of the time.

What if someone else in the picture reacts to the voice? Testing the whole frame, that gives a false yes eighty percent of the time. Testing only the person the detector found brings it down to under seven percent.

On the live site, you can try this yourself, with a computer-drawn face. It's not a real person. In clip three, a patch by the eye moves a third of a percent of the picture width, after some of the commands. Stillhere said yes, with a p value of 0.002, and circled a spot right next to it. It missed the smaller movement in clip one. And it said no to the clip where nothing was added.

Here is that movement, four times bigger, at half speed. At its real size, it's about one pixel.

Stillhere hasn't been tested on patients yet. That is the next step, alongside the standard bedside exam, with consent. Because some people who can't move are still there.

