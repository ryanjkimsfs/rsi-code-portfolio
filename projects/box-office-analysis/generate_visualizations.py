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
GENRES = ['Action', 'Adventure']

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


def safe_mkdir(path):
    os.makedirs(path, exist_ok=True)


def load_data(path):
    df = pd.read_csv(path)
    df['release_date'] = pd.to_datetime(df['release_date'], errors='coerce')
    df['release_year'] = df['release_date'].dt.year
    return df


def filter_by_genre(df, genre):
    return df[df['genres'].fillna('').str.contains(fr'\\b{genre}\\b', case=False, regex=True)].copy()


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


def plot_release_trend(df, genre, out_dir):
    yearly = df.dropna(subset=['release_year']).groupby('release_year')['id'].count().reset_index(name='count')
    if yearly.empty:
        plot_placeholder(f'{genre} Movies: Releases Per Year', os.path.join(out_dir, 'release_trend.png'))
        return
    fig, ax = plt.subplots(figsize=(10, 5))
    ax.plot(yearly['release_year'], yearly['count'], color='#1f77b4', linewidth=2)
    ax.set_title(f'{genre} Movies: Releases Per Year')
    ax.set_xlabel('Release Year')
    ax.set_ylabel('Number of Movies')
    save_plot(fig, os.path.join(out_dir, 'release_trend.png'))


def plot_rating_distribution(df, genre, out_dir):
    ratings = df['vote_average'].dropna()
    if ratings.empty:
        plot_placeholder(f'{genre} Movies: TMDB Rating Distribution', os.path.join(out_dir, 'rating_distribution.png'))
        return
    fig, ax = plt.subplots(figsize=(8, 5))
    sns.histplot(ratings, bins=20, kde=True, ax=ax, color='#2ca02c')
    ax.set_title(f'{genre} Movies: TMDB Rating Distribution')
    ax.set_xlabel('TMDB Vote Average')
    ax.set_ylabel('Count')
    save_plot(fig, os.path.join(out_dir, 'rating_distribution.png'))


def plot_runtime_distribution(df, genre, out_dir):
    runtimes = df['runtime'].dropna()
    if runtimes.empty:
        plot_placeholder(f'{genre} Movies: Runtime Distribution', os.path.join(out_dir, 'runtime_distribution.png'))
        return
    fig, ax = plt.subplots(figsize=(8, 5))
    sns.histplot(runtimes, bins=25, kde=True, ax=ax, color='#ff7f0e')
    ax.set_title(f'{genre} Movies: Runtime Distribution')
    ax.set_xlabel('Runtime (minutes)')
    ax.set_ylabel('Count')
    save_plot(fig, os.path.join(out_dir, 'runtime_distribution.png'))


def plot_budget_vs_revenue(df, genre, out_dir):
    subset = df[(df['budget'] > 0) & (df['revenue'] > 0)].copy()
    if subset.empty:
        plot_placeholder(f'{genre} Movies: Budget vs Revenue', os.path.join(out_dir, 'budget_vs_revenue.png'))
        return
    fig, ax = plt.subplots(figsize=(7, 6))
    sns.scatterplot(data=subset, x='budget', y='revenue', alpha=0.4, ax=ax, color='#9467bd')
    ax.set_xscale('log')
    ax.set_yscale('log')
    ax.set_title(f'{genre} Movies: Budget vs Revenue (log scale)')
    ax.set_xlabel('Budget (USD, log)')
    ax.set_ylabel('Revenue (USD, log)')
    save_plot(fig, os.path.join(out_dir, 'budget_vs_revenue.png'))


def plot_popularity_vs_rating(df, genre, out_dir):
    subset = df.dropna(subset=['popularity', 'vote_average'])
    if subset.empty:
        plot_placeholder(f'{genre} Movies: Popularity vs TMDB Rating', os.path.join(out_dir, 'popularity_vs_rating.png'))
        return
    if len(subset) > 30000:
        subset = subset.sample(30000, random_state=42)
    fig, ax = plt.subplots(figsize=(7, 6))
    sns.regplot(data=subset, x='popularity', y='vote_average',
                scatter_kws={'alpha': 0.25, 'color': '#d62728'},
                line_kws={'color': '#111111'}, ax=ax)
    ax.set_title(f'{genre} Movies: Popularity vs TMDB Rating')
    ax.set_xlabel('Popularity')
    ax.set_ylabel('TMDB Vote Average')
    save_plot(fig, os.path.join(out_dir, 'popularity_vs_rating.png'))


def plot_top_directors(df, genre, out_dir):
    top = (
        df['director']
        .fillna('Unknown')
        .str.split(',')
        .explode()
        .str.strip()
    )
    top = top[top != '']
    counts = top.value_counts().head(10)
    if counts.empty:
        plot_placeholder(f'{genre} Movies: Top 10 Directors by Count', os.path.join(out_dir, 'top_directors.png'))
        return
    fig, ax = plt.subplots(figsize=(8, 5))
    sns.barplot(x=counts.values, y=counts.index, ax=ax, color='#8c564b')
    ax.set_title(f'{genre} Movies: Top 10 Directors by Count')
    ax.set_xlabel('Number of Movies')
    ax.set_ylabel('Director')
    save_plot(fig, os.path.join(out_dir, 'top_directors.png'))

def plot_genre_comparison(df, out_dir):
    # Compare Action & Adventure as a combined (holistic) genre vs all other genres
    data = df.copy()
    genres = data['genres'].fillna('')
    is_action = genres.str.contains(r'\\bAction\\b', case=False, regex=True)
    is_adventure = genres.str.contains(r'\\bAdventure\\b', case=False, regex=True)
    data['holistic_genre'] = np.where(is_action | is_adventure, 'Action & Adventure', 'Other Genres')

    palette = ['#1f78b4', '#ff7f00']

    fig, axes = plt.subplots(1, 2, figsize=(13, 5.5))
    rating_data = data.dropna(subset=['vote_average'])
    runtime_data = data.dropna(subset=['runtime'])
    if rating_data.empty:
        axes[0].axis('off')
        axes[0].text(0.5, 0.5, 'No ratings data', ha='center', va='center', fontsize=12, color='#666666')
    else:
        sns.boxplot(
            data=rating_data,
            x='holistic_genre',
            y='vote_average',
            ax=axes[0],
            palette=palette
        )
        axes[0].set_title('TMDB Rating Distribution')
        axes[0].set_xlabel('')
        axes[0].set_ylabel('Vote Average')

    if runtime_data.empty:
        axes[1].axis('off')
        axes[1].text(0.5, 0.5, 'No runtime data', ha='center', va='center', fontsize=12, color='#666666')
    else:
        sns.boxplot(
            data=runtime_data,
            x='holistic_genre',
            y='runtime',
            ax=axes[1],
            palette=palette
        )
        axes[1].set_title('Runtime Distribution')
        axes[1].set_xlabel('')
        axes[1].set_ylabel('Runtime (minutes)')

    fig.suptitle('Action & Adventure vs Other Genres', fontsize=18, y=1.03)
    save_plot(fig, os.path.join(out_dir, 'holistic_genre_comparison.png'))

    # Release trend comparison
    trend = data.dropna(subset=['release_year'])
    trend = (
        trend.groupby(['release_year', 'holistic_genre'])['id']
        .count()
        .reset_index(name='count')
    )
    if trend.empty:
        plot_placeholder('Releases Per Year', os.path.join(out_dir, 'holistic_release_trend.png'))
        return
    fig, ax = plt.subplots(figsize=(12.5, 5.5))
    sns.lineplot(
        data=trend,
        x='release_year',
        y='count',
        hue='holistic_genre',
        palette=palette,
        linewidth=2.5,
        ax=ax
    )
    ax.set_title('Releases Per Year')
    ax.set_xlabel('Release Year')
    ax.set_ylabel('Number of Movies')
    ax.legend(title='')
    save_plot(fig, os.path.join(out_dir, 'holistic_release_trend.png'))


def generate_summary(df, genre, out_dir):
    summary = {
        'genre': genre,
        'movies': len(df),
        'median_rating': df['vote_average'].median(),
        'median_runtime': df['runtime'].median(),
        'median_budget': df.loc[df['budget'] > 0, 'budget'].median(),
        'median_revenue': df.loc[df['revenue'] > 0, 'revenue'].median(),
        'median_popularity': df['popularity'].median(),
        'year_min': df['release_year'].min(),
        'year_max': df['release_year'].max(),
    }
    pd.DataFrame([summary]).to_csv(os.path.join(out_dir, 'summary.csv'), index=False)


def main():
    df = load_data(DATA_PATH)
    # Keep only Action or Adventure movies
    genre_mask = df['genres'].fillna('').str.contains(r'\\b(?:Action|Adventure)\\b', case=False, regex=True)
    df = df[genre_mask].copy()
    safe_mkdir(OUTPUT_DIR)

    for genre in GENRES:
        gdf = filter_by_genre(df, genre)
        out_dir = os.path.join(OUTPUT_DIR, genre.lower())
        safe_mkdir(out_dir)

        plot_release_trend(gdf, genre, out_dir)
        plot_rating_distribution(gdf, genre, out_dir)
        plot_runtime_distribution(gdf, genre, out_dir)
        plot_budget_vs_revenue(gdf, genre, out_dir)
        plot_popularity_vs_rating(gdf, genre, out_dir)
        plot_top_directors(gdf, genre, out_dir)
        generate_summary(gdf, genre, out_dir)

    # Cross-genre comparison (Action & Adventure only, already filtered)
    combined_dir = os.path.join(OUTPUT_DIR, 'combined')
    safe_mkdir(combined_dir)
    plot_genre_comparison(df, combined_dir)


if __name__ == '__main__':
    main()
