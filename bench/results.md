
held out (S06-S10): 540 null runs

| method | no movement | 0.1 px (0.03%) | 0.2 px (0.06%) | 0.3 px (0.09%) | 0.5 px (0.16%) | 0.8 px (0.25%) |
|---|---|---|---|---|---|---|
| Stillhere (p < 0.05) | 5.0% | 14.8% | 38.3% | 52.0% | 66.7% | 76.1% |
| Rater rule (k=2, 30%) | 11.9% | 12.0% | 12.0% | 13.7% | 27.8% | 55.0% |
| t-test best block (p < 0.05) | 78.0% | 80.4% | 84.3% | 86.7% | 89.1% | 91.1% |
| t-test Bonferroni | 6.3% | 7.2% | 9.3% | 11.1% | 14.3% | 16.1% |
| Rater rule, tuned (k=3) | 6.3% | 6.3% | 6.5% | 6.7% | 17.0% | 36.3% |
| t-test, tuned (p < 5.8e-5) | 3.9% | 4.3% | 6.5% | 7.4% | 10.7% | 12.2% |

tuning (S01-S05): 560 null runs

| method | no movement | 0.1 px (0.03%) | 0.2 px (0.06%) | 0.3 px (0.09%) | 0.5 px (0.16%) | 0.8 px (0.25%) |
|---|---|---|---|---|---|---|
| Stillhere (p < 0.05) | 6.1% | 14.3% | 33.9% | 46.6% | 63.2% | 76.3% |
| Rater rule (k=2, 30%) | 10.9% | 10.7% | 10.9% | 10.9% | 15.5% | 45.2% |
| t-test best block (p < 0.05) | 81.6% | 85.0% | 88.8% | 91.3% | 93.2% | 94.5% |
| t-test Bonferroni | 9.1% | 9.5% | 12.1% | 15.4% | 17.1% | 19.8% |
| Rater rule, tuned (k=3) | 5.0% | 5.0% | 5.0% | 5.0% | 5.2% | 22.3% |
| t-test, tuned (p < 5.8e-5) | 5.0% | 5.2% | 7.0% | 9.3% | 11.6% | 15.0% |

[exited with code 0]

## Person detector, bystander in shot (bench/bystander.mjs)

Held-out clip (patient, 320 px) with a 160 px strip from another subject's clip beside it (bystander). Bystander moves 1 px after 70% of commands; patient moves 0.5 px when responding. Patient box from EfficientDet-Lite0 on the patient clip alone. 135 clips x 2 schedules = 270 runs per row.

| patient | bystander | whole frame | person only (box pad 0) | person only (box pad 10%) |
|---|---|---|---|---|
| still | still | 4.8% | 5.9% | 6.3% |
| still | moves | 80.4% | 6.7% | 15.2% |
| responds | still | 67.0% | 68.1% | 68.1% |
| responds | moves | 94.1% | 68.5% | 72.2% |

A 10% pad reaches into the bystander strip, so the app uses the box unpadded.

## Learned response weights (bench/learn.mjs, KERNEL=1 bench/run.mjs)

Fitted on 70 tuning clips (S01-S05), 140 positives, 770 negatives. Held out S06-S10, 270 runs per column.

| statistic | no movement | 0.3 px | 0.5 px |
|---|---|---|---|
| flat window (default before) | 5.2% | 53.0% | 68.1% |
| learned weights | 3.0% | 56.3% | 68.5% |
