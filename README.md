# Ask-Lytics

AI-Powered Natural Language Data Analytics Platform

---

## Overview

Ask-Lytics is an AI-powered analytics platform that allows users to interact with datasets using natural language instead of writing SQL queries manually.

Users can upload CSV or Excel datasets and ask questions in plain English such as:

* "Show top 10 products by sales"
* "Compare movies and TV shows on Netflix"
* "Show monthly sales trend"

The platform automatically:

1. Understands the question using LLMs
2. Converts natural language into SQL queries
3. Executes the SQL safely
4. Generates interactive charts and tables
5. Displays insights instantly

Ask-Lytics is designed to help non-technical users analyze data without requiring SQL knowledge.

---

# Features

## AI-Powered Natural Language Queries

Users can ask questions in plain English.

Example:

```text
Show top 5 countries by Netflix titles
```

The system automatically generates SQL queries.

---

## CSV and Excel Upload Support

Supports:

* CSV files
* XLSX files
* XLS files

Uploaded datasets are automatically converted into database tables.

---

## Automatic SQL Generation

Uses Groq API with LLaMA models to:

* understand dataset schema
* generate optimized SQL queries
* perform aggregations and filtering

---

## Interactive Charts

Automatically generates:

* Bar Charts
* Line Charts
* Pie Charts
* Scatter Plots
* Tables

using Chart.js.

---

## SQL Safety Validation

Only safe read-only queries are allowed.

Blocked operations:

* DROP
* DELETE
* UPDATE
* INSERT
* ALTER

---

## Query History

Stores previous queries and generated SQL for easy access.

---

## Multi-Dataset Support

Users can upload multiple datasets and analyze them independently.

---

## Responsive Dashboard UI

Modern responsive analytics dashboard with:

* sidebar navigation
* chart tabs
* dataset management
* query history
* sample datasets

---

# Tech Stack

| Layer           | Technology            |
| --------------- | --------------------- |
| Frontend        | HTML, CSS, JavaScript |
| Charts          | Chart.js              |
| Backend         | Flask                 |
| ORM             | SQLAlchemy            |
| Database        | SQLite                |
| AI Model        | Groq API + LLaMA      |
| Data Processing | Pandas                |
| File Handling   | Werkzeug              |

---

# System Architecture

```text
User
  ↓
Frontend Dashboard
  ↓
Flask Backend API
  ↓
Dataset Schema Extraction
  ↓
Groq LLM API
  ↓
Natural Language → SQL
  ↓
SQL Validation Layer
  ↓
SQLite Database Execution
  ↓
Results + Visualization
  ↓
Frontend Charts & Tables
```

---

# Project Workflow

## Step 1 — Upload Dataset

Users upload:

* CSV
* Excel

files through the dashboard.

---

## Step 2 — Dataset Processing

The backend:

* reads the dataset using Pandas
* cleans column names
* creates SQLite tables dynamically
* extracts schema information

---

## Step 3 — Ask Questions

Users ask questions in natural language.

Example:

```text
Show top 10 products by revenue
```

---

## Step 4 — AI Generates SQL

The schema and question are sent to Groq LLM.

Generated example:

```sql
SELECT product_name, SUM(revenue) AS total_revenue
FROM sales
GROUP BY product_name
ORDER BY total_revenue DESC
LIMIT 10;
```

---

## Step 5 — SQL Validation

The backend validates SQL queries to ensure only safe SELECT queries are executed.

---

## Step 6 — Execute Query

The validated SQL query runs on SQLite.

---

## Step 7 — Generate Visualization

The system recommends the best chart type automatically.

---

## Step 8 — Display Results

Results are shown as:

* tables
* charts
* SQL output

inside the dashboard.

---

# Folder Structure

```text
ask-lytics/
│
├── static/
│   ├── css/
│   │   └── style.css
│   │
│   ├── js/
│   │   └── app.js
│
├── templates/
│   └── index.html
│
├── uploads/
│
├── app.py
├── requirements.txt
├── README.md
├── .gitignore
└── screenshots/
```

---

# Installation Guide

## Step 1 — Clone Repository

```bash
git clone https://github.com/yourusername/ask-lytics.git
```

```bash
cd ask-lytics
```

---

## Step 2 — Create Virtual Environment

### Windows

```bash
python -m venv venv
```

```bash
venv\Scripts\activate
```

### Linux / Mac

```bash
python3 -m venv venv
```

```bash
source venv/bin/activate
```

---

## Step 3 — Install Dependencies

```bash
pip install -r requirements.txt
```

---

## Step 4 — Configure Environment Variables

Create a `.env` file.

```env
GROQ_API_KEY=your_groq_api_key
SECRET_KEY=your_secret_key
```

---

## Step 5 — Run Application

```bash
python app.py
```

---

## Step 6 — Open Browser

```text
http://127.0.0.1:5000
```

---

# Required Python Packages

```txt
Flask
Flask-SQLAlchemy
pandas
groq
sqlalchemy
openpyxl
python-dotenv
werkzeug
```

---

# API Routes

| Route          | Method | Description           |
| -------------- | ------ | --------------------- |
| /              | GET    | Main dashboard        |
| /upload        | POST   | Upload datasets       |
| /query         | POST   | Ask AI queries        |
| /datasets      | GET    | Get uploaded datasets |
| /datasets/<id> | DELETE | Delete dataset        |
| /history       | GET    | Query history         |
| /sample-data   | GET    | Sample datasets       |

---

# Sample Questions

## Netflix Dataset

```text
How many movies vs TV shows are there?
```

```text
Top 10 countries by Netflix titles
```

```text
Show content growth over years
```

```text
Most common ratings on Netflix
```

---

## Sales Dataset

```text
Top 5 products by sales
```

```text
Monthly revenue trend
```

```text
Which region has highest profit?
```

```text
Average discount by category
```

---

# Security Features

## SQL Validation

Only SELECT queries are allowed.

Dangerous SQL operations are blocked.

---

## File Validation

Allowed file types:

* CSV
* XLSX
* XLS

---

## Upload Size Limit

Maximum upload size:

```text
32 MB
```

---

# Future Improvements

* PostgreSQL support
* Snowflake support
* BigQuery integration
* Authentication system
* Team workspaces
* Dashboard saving
* Scheduled reports
* Cloud deployment
* Voice-based analytics
* AI-generated business insights

---

# Challenges Faced

* Dynamic SQL generation
* Schema-aware prompting
* SQL security validation
* Handling different dataset structures
* Chart recommendation logic
* Managing large query outputs

---

# Key Learnings

This project helped in understanding:

* LLM integration
* Prompt engineering
* SQL generation pipelines
* Backend API development
* Database systems
* Data visualization
* Flask architecture
* Frontend integration

---

# Screenshots

Add screenshots inside:

```text
screenshots/
```

Recommended screenshots:

* Dashboard UI
* Dataset Upload
* AI Query Generation
* Charts and Analytics
* SQL Output
* Query History

---

# Deployment

## Frontend

Can be deployed on:

* Vercel
* Netlify

## Backend

Can be deployed on:

* Render
* Railway
* PythonAnywhere

---

# GitHub Upload Commands

```bash
git init
```

```bash
git add .
```

```bash
git commit -m "Initial commit"
```

```bash
git branch -M main
```

```bash
git remote add origin https://github.com/yourusername/ask-lytics.git
```

```bash
git push -u origin main
```

---

# Demo Video Explanation

Ask-Lytics allows users to upload datasets and analyze them using natural language.

The system converts English questions into SQL queries using AI, executes them safely, and generates interactive visualizations automatically.

The platform combines:

* AI Engineering
* Backend Development
* Databases
* Data Analytics
* Visualization

inside a single production-style application.

---

# Author

Sahil Bhardwaj

---

# License

This project is licensed under the MIT License.
