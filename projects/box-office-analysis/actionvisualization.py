import pandas as pd
import matplotlib.pyplot as plt

# Load data (update the path or filename if needed)
df = pd.read_csv("TMDB_action_only.csv")

# Create box plot for revenue
plt.figure()
plt.boxplot(df["revenue"].dropna())
plt.title("Revenue Distribution")
plt.ylabel("Revenue")
plt.show()
