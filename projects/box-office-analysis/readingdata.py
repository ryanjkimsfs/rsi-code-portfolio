import os

OUTPUT_DIR = 'outputs'
os.makedirs(os.path.join(OUTPUT_DIR, '.mplconfig'), exist_ok=True)
os.environ.setdefault('MPLCONFIGDIR', os.path.join(OUTPUT_DIR, '.mplconfig'))

import pandas as pd
import numpy as np
import matplotlib
matplotlib.use('Agg')
import seaborn as sns
import matplotlib.pyplot as plt

DATA_PATH = 'TMDB_all_movies.csv'
OUTPUT_PATH = 'TMDB_action_adventure.csv'

sns.set_theme(style='whitegrid', context='talk')
plt.rcParams.update({
    'figure.facecolor': '#fbfbfd',
    'axes.facecolor': '#fbfbfd',
    'axes.edgecolor': '#333333',
    'axes.labelcolor': '#222222',
    'text.color': '#222222',
    'xtick.color': '#333333',
    'ytick.color': '#333333',
    'grid.color': '#e2e6ef',
})


def load_data(path):
    df = pd.read_csv(path)
    df['release_date'] = pd.to_datetime(df.get('release_date'), errors='coerce')
    df['release_year'] = df['release_date'].dt.year
    return df


def filter_action_adventure(df):
    genre_mask = df['genres'].fillna('').str.contains(
        r'\b(?:Action|Adventure)\b',
        case=False,
        regex=True
    )
    df = df[genre_mask].copy()
    df = df.drop(columns=['status', 'overview', 'tagline', 'poster_path'], errors='ignore')
    return df


def filter_by_genre(df, genre):
    return df[df['genres'].fillna('').str.contains(fr'\b{genre}\b', case=False, regex=True)].copy()


def safe_mkdir(path):
    os.makedirs(path, exist_ok=True)


def save_plot(fig, out_path):
    fig.tight_layout()
    fig.savefig(out_path, dpi=150)
    plt.close(fig)


def plot_placeholder(title, out_path, subtitle='Not enough data to chart'):
    fig, ax = plt.subplots(figsize=(8, 4.5))
    ax.axis('off')
    ax.text(0.5, 0.6, title, ha='center', va='center', fontsize=16, weight='bold')
    ax.text(0.5, 0.4, subtitle, ha='center', va='center', fontsize=12, color='#666666')
    save_plot(fig, out_path)


def plot_box(df, col, genre, out_dir, color):
    series = df[col].dropna()
    out_path = os.path.join(out_dir, f'{col}_boxplot.png')
    if series.empty:
        plot_placeholder(f'{genre} Movies: {col} Boxplot', out_path)
        return
    fig, ax = plt.subplots(figsize=(6.5, 5))
    sns.boxplot(y=series, ax=ax, color=color)
    ax.set_title(f'{genre} Movies: {col.replace("_", " ").title()}')
    ax.set_xlabel('')
    ax.set_ylabel(col.replace('_', ' ').title())
    save_plot(fig, out_path)


def plot_hist(df, col, genre, out_dir, color):
    series = df[col].dropna()
    out_path = os.path.join(out_dir, f'{col}_hist.png')
    if series.empty:
        plot_placeholder(f'{genre} Movies: {col} Distribution', out_path)
        return
    fig, ax = plt.subplots(figsize=(7.5, 5))
    sns.histplot(series, bins=25, kde=True, ax=ax, color=color)
    ax.set_title(f'{genre} Movies: {col.replace("_", " ").title()} Distribution')
    ax.set_xlabel(col.replace('_', ' ').title())
    ax.set_ylabel('Count')
    save_plot(fig, out_path)


def plot_budget_vs_revenue(df, genre, out_dir, color):
    subset = df[(df.get('budget', 0) > 0) & (df.get('revenue', 0) > 0)].copy()
    out_path = os.path.join(out_dir, 'budget_vs_revenue.png')
    if subset.empty:
        plot_placeholder(f'{genre} Movies: Budget vs Revenue', out_path)
        return
    fig, ax = plt.subplots(figsize=(7, 6))
    sns.scatterplot(data=subset, x='budget', y='revenue', alpha=0.35, ax=ax, color=color)
    ax.set_xscale('log')
    ax.set_yscale('log')
    ax.set_title(f'{genre} Movies: Budget vs Revenue (log scale)')
    ax.set_xlabel('Budget (USD, log)')
    ax.set_ylabel('Revenue (USD, log)')
    save_plot(fig, out_path)


def plot_release_trend(df, genre, out_dir, color):
    yearly = df.dropna(subset=['release_year']).groupby('release_year')['id'].count().reset_index(name='count')
    out_path = os.path.join(out_dir, 'release_trend.png')
    if yearly.empty:
        plot_placeholder(f'{genre} Movies: Releases Per Year', out_path)
        return
    fig, ax = plt.subplots(figsize=(9.5, 5))
    ax.plot(yearly['release_year'], yearly['count'], color=color, linewidth=2.5)
    ax.set_title(f'{genre} Movies: Releases Per Year')
    ax.set_xlabel('Release Year')
    ax.set_ylabel('Number of Movies')
    save_plot(fig, out_path)


def generate_visualizations(df, genre, out_dir, color):
    safe_mkdir(out_dir)
    plot_box(df, 'vote_average', genre, out_dir, color)
    plot_box(df, 'runtime', genre, out_dir, color)
    plot_hist(df, 'vote_average', genre, out_dir, color)
    plot_hist(df, 'runtime', genre, out_dir, color)
    plot_budget_vs_revenue(df, genre, out_dir, color)
    plot_release_trend(df, genre, out_dir, color)


def main():
    if not os.path.exists(DATA_PATH):
        raise FileNotFoundError(f'Missing input file: {DATA_PATH}')
    df = load_data(DATA_PATH)
    df = filter_action_adventure(df)
    df.to_csv(OUTPUT_PATH, index=False)

    safe_mkdir(OUTPUT_DIR)
    action_df = filter_by_genre(df, 'Action')
    adventure_df = filter_by_genre(df, 'Adventure')

    generate_visualizations(action_df, 'Action', os.path.join(OUTPUT_DIR, 'reading_action'), '#1f77b4')
    generate_visualizations(adventure_df, 'Adventure', os.path.join(OUTPUT_DIR, 'reading_adventure'), '#ff7f0e')


if __name__ == '__main__':
    main()
