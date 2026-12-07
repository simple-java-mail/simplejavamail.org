"""Plot measured acceptance rates and count outcomes at the largest wave size."""
import csv
import gzip
import sys
from pathlib import Path

import matplotlib

matplotlib.use('Agg')
import matplotlib.pyplot as plt


def main(directory):
    with (directory / 'summary.csv').open(encoding='utf-8') as stream:
        rows = list(csv.DictReader(stream))
    with gzip.open(directory / 'sends.tsv.gz', 'rt', encoding='utf-8') as stream:
        outcomes = list(csv.DictReader(stream, delimiter='\t'))

    widths = [1, 2, 4, 8]
    positions = range(len(widths))
    worker_color = '#006978'
    relay_color = '#71438a'
    refusal_color = '#a24322'
    ink = '#152b32'

    fig, (rate, counts) = plt.subplots(2, 1, figsize=(6.6, 6.3))
    fig.subplots_adjust(left=.105, right=.95, top=.92, bottom=.105, hspace=.65)
    runs = [
        ('client-cap', '2 SJM workers', worker_color, 'o', '-', 6),
        ('relay-cap', '2 Postfix sessions', relay_color, 's', '--', 10),
    ]
    measured = {mode: {int(row['width']): row for row in rows if row['mode'] == mode}
                for mode, *_ in runs}

    # Draw the larger relay outlines first, then the smaller filled worker markers.
    # Both traces keep their measured coordinates when they overlap.
    for order, (mode, label, color, marker, style, marker_size) in enumerate(runs):
        values = [float(measured[mode][width]['accepted_per_s']) for width in widths]
        rate.plot(positions, values, label=f'{label} ({values[-1]:.3f}/s at 8)',
                  color=color, marker=marker, linestyle=style, linewidth=2.2,
                  markersize=marker_size, markeredgewidth=1.4,
                  markerfacecolor='none' if mode == 'relay-cap' else color,
                  zorder=4 - order)
    rate.set_title('Accepted sends per second', loc='left', fontsize=15, weight='bold', color=ink, pad=10)
    rate.set_xticks(positions, widths)
    rate.set_xlabel('Sends offered per wave', fontsize=11)
    peak = max(float(row['accepted_per_s']) for group in measured.values() for row in group.values())
    rate.set_ylim(0, max(2.05, peak * 1.14))
    rate.grid(axis='y', alpha=.23)
    rate.legend(loc='lower right', frameon=False, fontsize=10.4)

    maximum_width = widths[-1]
    measured_waves = int(measured['client-cap'][maximum_width]['blocks'])
    max_attempted = max(int(measured[mode][maximum_width]['submitted']) for mode, *_ in runs)
    counts.set_title(f'Outcomes at {maximum_width} sends per wave', loc='left',
                     fontsize=15, weight='bold', color=ink, pad=12)
    counts.text(0, 1.52, f'{measured_waves} measured waves per run', fontsize=10.5, color='#42535a')
    for y, (mode, label, color, *_) in zip((.97, .04), runs):
        row = measured[mode][maximum_width]
        accepted = int(row['accepted'])
        failed = int(row['failed'])
        counts.text(0, y + .24, label, va='bottom', color=color, fontsize=11.8, weight='bold')
        counts.text(max_attempted, y + .24, f"{float(row['elapsed_s']):.3f} s total",
                    ha='right', va='bottom', color=ink, fontsize=11)
        counts.barh(y, accepted, height=.32, color=worker_color, zorder=3)
        if accepted:
            counts.text(accepted / 2, y, f'{accepted} accepted', ha='center',
                        va='center', color='white', fontsize=11.5, weight='bold')
        if failed:
            refused = sum(item['mode'] == mode and int(item['width']) == maximum_width
                          and int(item['repeat']) > 0
                          and '421 while opening the connection' in item['failure']
                          for item in outcomes)
            outcome_label = 'refused' if refused == failed else 'failed'
            counts.barh(y, failed, height=.32, left=accepted, color=refusal_color, zorder=3)
            counts.text(accepted + failed / 2, y, f'{failed} {outcome_label}', ha='center',
                        va='center', color='white', fontsize=11.5, weight='bold')

    counts.set(xlim=(0, max_attempted), ylim=(-.22, 1.68), yticks=[])
    counts.set_xticks([0, max_attempted / 4, max_attempted / 2, max_attempted * 3 / 4, max_attempted])
    counts.set_xlabel('Sends attempted', fontsize=11)
    counts.grid(axis='x', alpha=.23)
    counts.spines['left'].set_visible(False)
    for axis in (rate, counts):
        axis.tick_params(labelsize=11)
        axis.spines[['top', 'right']].set_visible(False)
    fig.savefig(directory / 'plateaus.png', dpi=180, facecolor='white')
    plt.close(fig)


if __name__ == '__main__':
    main(Path(sys.argv[1]))
