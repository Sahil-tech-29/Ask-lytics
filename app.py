import os
import json
import re
import pandas as pd
from flask import Flask, render_template, request, jsonify, session
from flask_sqlalchemy import SQLAlchemy
from groq import Groq
from werkzeug.utils import secure_filename
import sqlalchemy
from sqlalchemy import text, inspect
import traceback


# Initialize the app

app = Flask(__name__)


app.secret_key = os.environ.get("SECRET_KEY", "dev-secret-change-in-prod")
app.config["SQLALCHEMY_DATABASE_URI"] = "sqlite:///app.db"
app.config["SQLALCHEMY_TRACK_MODIFICATIONS"] = False

# File upload settings
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
UPLOAD_FOLDER = os.path.join(BASE_DIR, "uploads")
os.makedirs(UPLOAD_FOLDER, exist_ok=True)

app.config["UPLOAD_FOLDER"] = UPLOAD_FOLDER
# MAX size for csv upload should be 32 MB
app.config["MAX_CONTENT_LENGTH"] = 32 * 1024 * 1024  


# Initialize the database as Sqllite 
db = SQLAlchemy(app)

# Initialize the Groq client 
client = Groq(api_key=os.environ.get("GROQ_API_KEY", ""))


# Only these file types are allowed for upload
ALLOWED_EXTENSIONS = {"csv", "xlsx", "xls"}



# Handle all kind of erros if come 
@app.errorhandler(400)
def bad_request(e):
    return jsonify({"error": str(e)}), 400
 
@app.errorhandler(404)
def not_found(e):
    return jsonify({"error": "Not found"}), 404
 
@app.errorhandler(413)
def too_large(e):
    return jsonify({"error": "File too large. Maximum 32MB."}), 413
 
@app.errorhandler(500)
def internal_error(e):
    return jsonify({"error": "Internal server error", "detail": str(e)}), 500





# Model for storing query history
# The data is stored in this format in the database 
class QueryHistory(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    question = db.Column(db.Text, nullable=False)
    sql = db.Column(db.Text)
    result_summary = db.Column(db.Text)
    chart_type = db.Column(db.String(50))
    created_at = db.Column(db.DateTime, server_default=db.func.now())


# Model for storing uploaded datasets
class UploadedDataset(db.Model):
    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(200), nullable=False)
    table_name = db.Column(db.String(200), nullable=False)
    row_count = db.Column(db.Integer)
    columns_json = db.Column(db.Text)
    created_at = db.Column(db.DateTime, server_default=db.func.now())





# Function to check if the uploaded file is of an allowed type by checking its extension against the allowed list.
def allowed_file(filename):
    # return true if the file has an extension and that extension is in the allowed list
    return "." in filename and filename.rsplit(".", 1)[1].lower() in ALLOWED_EXTENSIONS



# Function to sanitize table names by replacing non-alphanumeric characters with underscores and ensuring it doesn't start with a digit.
def sanitize_table_name(name):
    name = re.sub(r"[^a-zA-Z0-9_]", "_", name).strip("_").lower() # replace non-alphanumeric characters with underscores
    if not name:
        name = "table"
    
    if name[0].isdigit(): # if the name starts with a digit, prepend "t_"
        name = "t_" + name
    return name[:60]



# Function to get the schema context for all uploaded datasets, which includes table names, columns, and row counts. 
# This context is used to help the Groq model generate accurate SQL queries based on the user's question.
def get_schema_context():
    datasets = UploadedDataset.query.all() # retrieve all uploaded datasets from the database
    if not datasets:# if there are no datasets, return None to indicate that the schema context cannot be generated
        return None
    parts = []# for each dataset, extract the table name, columns with its type , and row count, and format it into a readable string
    for ds in datasets:
        cols = json.loads(ds.columns_json) if ds.columns_json else [] # parse the columns JSON to get a list of column dictionaries
        col_str = ", ".join([f"{c['name']} ({c['type']})" for c in cols]) # create a string representation of the columns in the format "column_name (data_type)"
        parts.append(f"Table: {ds.table_name}\nColumns: {col_str}\nRows: {ds.row_count}") # add the formatted string for this dataset to the parts list
    return "\n\n".join(parts) # join all dataset descriptions into a single string with double newlines separating them 

# for example if there are two datasets, the returned string might look like:
# Table: sales_data and Columns: order_id (INTEGER), product_name (TEXT), quantity (INTEGER), price (REAL) and row count: 1000
# Table: customer_info and Columns: customer_id (INTEGER), name (TEXT), email (TEXT) and row count: 500

# This schema context provides the Groq model with the necessary information about the database structure to generate accurate SQL queries based on user questions.
# For example, if the user asks "What are the top 5 products by total sales?", 
# the Groq model can look at the schema context, see that there is a table called "sales_data" with columns like "product_name" and "price", and generate a SQL query that sums the price by product_name and orders by total sales to answer the user's question.
# If no datasets have been uploaded yet, the function returns None, which can be used to prompt the user to upload a dataset before asking questions.






# This function retrieves a sample of values from a specified table in the database, limited to a certain number of rows (default is 3).
def get_sample_values(table_name, limit=3):
    try:
        engine = db.engine  
        with engine.connect() as conn:
            result = conn.execute(text(f"SELECT * FROM {table_name} LIMIT {limit}"))
            rows = [dict(zip(result.keys(), r)) for r in result]
        return json.dumps(rows, default=str)
    except Exception:
        return "[]"
# For example, the output might look like:
# [
#   {"order_id": 1, "product_name": "Widget A", "quantity": 10, "price": 19.99},
#   {"order_id": 2, "product_name": "Widget B", "quantity": 5, "price": 29.99},
#   {"order_id": 3, "product_name": "Widget C", "quantity": 2, "price": 9.99}
# ]         





# This function calls the Groq API to generate a response
def ask_groq(system_prompt, user_message, temperature=0.1):
    response = client.chat.completions.create(
        model="llama-3.1-8b-instant",
        messages=[
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_message},
        ],
        temperature=0.0,
        max_tokens=1024,
    )
    return response.choices[0].message.content.strip()




# This function takes a natural language question and the schema context, constructs a system prompt for the Groq model, and calls the ask_groq function to get a SQL query as a response.
def nl_to_sql(question, schema_context):

    system = f"""You are an expert SQL analyst. Given a database schema, write a single valid SQLite SELECT query to answer the user's question.

SCHEMA:
{schema_context}

RULES:
- Return ONLY the raw SQL query, nothing else. No markdown, no explanation, no backticks.
- Use only SELECT statements. No INSERT, UPDATE, DELETE, DROP, CREATE.
- Use proper SQLite syntax.
- Limit results to 500 rows maximum using LIMIT unless the user asks for aggregations.
- If the question is unclear, write the most reasonable query.
"""
    return ask_groq(system, question)



# This function takes the user's question, the columns returned by the SQL query, and the number of rows in the result, and constructs a system prompt for the Groq model to suggest an appropriate chart type and axis mappings for visualizing the results.
def suggest_visualization(question, columns, row_count):
    system = """You are a data visualization expert. Given a question and query result columns, suggest the best chart.
Return ONLY valid JSON in this exact format (no markdown):
{"chartType": "bar|line|pie|scatter|table", "xAxis": "column_name", "yAxis": "column_name", "title": "short chart title"}
If table is best, set xAxis and yAxis to null."""

    user = f"Question: {question}\nResult columns: {columns}\nRow count: {row_count}"

    raw = ask_groq(system, user)
    try:
        raw = re.sub(r"```json|```", "", raw).strip()
        return json.loads(raw)
    except Exception:
        return {"chartType": "table", "xAxis": None, "yAxis": None, "title": "Results"}



# This function executes a read-only SQL query against the database and returns the column names and rows of the result. It first checks that the query starts with SELECT or WITH to ensure it's a read-only query, then executes it with a LIMIT of 500 to prevent large result sets.
# example usage: if the input SQL query is "SELECT product_name, SUM(price) as total_sales FROM sales_data GROUP BY product_name ORDER BY total_sales DESC",
# the function will execute this query against the database, retrieve the column names (e.g., "product_name" and "total_sales") and the rows of results (e.g., "Widget A", 199.90; "Widget B", 149.95; etc.), and return them as a tuple of (columns, rows).
def run_sql_safe(sql):
    sql_clean = sql.strip().rstrip(";")
    # Reject anything that isn't SELECT
    first_word = sql_clean.split()[0].upper()
    if first_word not in ("SELECT", "WITH"):
        raise ValueError("Only SELECT queries are allowed.")
    engine = db.engine
    with engine.connect() as conn:
        if "LIMIT" not in sql_clean.upper():
            sql_clean += " LIMIT 500"

        result = conn.execute(text(sql_clean))
        columns = list(result.keys())
        rows = [list(r) for r in result]
    return columns, rows







# Routes for the Flask app

@app.route("/")
def index():
    datasets = UploadedDataset.query.order_by(UploadedDataset.created_at.desc()).all()
    history = QueryHistory.query.order_by(QueryHistory.created_at.desc()).limit(10).all()
    return render_template("index.html", datasets=datasets, history=history)



# route to handle file uploads. It checks for the presence of a file in the request, validates the file type, saves it to the server, reads it into a pandas DataFrame, cleans the column names, generates a sanitized table name, saves the DataFrame to the SQLite database, collects column information, and returns a JSON response with details about the uploaded dataset and a sample of its values.
@app.route("/upload", methods=["POST"])
def upload_file():
    if "file" not in request.files: # check if the request contains a file part
        return jsonify({"error": "No file provided"}), 400 # if not, return a JSON error response with a 400 Bad Request status code
    file = request.files["file"] # get the file from the request
    if file.filename == "" or not allowed_file(file.filename): # check if the file has a valid filename and is of an allowed type
        return jsonify({"error": "Invalid file type. Use CSV or Excel."}), 400 # if not, return a JSON error response with a 400 Bad Request status code


    # Save the file to the upload folder
    filename = secure_filename(file.filename)
    filepath = os.path.join(app.config["UPLOAD_FOLDER"], filename)
    file.save(filepath)



    try:
        ext = filename.rsplit(".", 1)[1].lower() # determine the file extension to decide how to read it into a DataFrame
        if ext == "csv":
           # if it's a CSV file, read it using pandas' read_csv function
            df = None

            for enc in ("utf-8", "utf-8-sig", "latin-1", "cp1252"):
                try:
                    df = pd.read_csv(filepath, encoding=enc, low_memory=False)
                    break
                except UnicodeDecodeError:
                    continue

            if df is None:
                return jsonify({"error": "Could not decode CSV file"}), 400
        else:
            df = pd.read_excel(filepath) # if it's an Excel file, read it using pandas' read_excel function

        # Clean column names by replacing non-alphanumeric characters with underscores, converting to lowercase, and stripping leading/trailing underscores. This ensures that the column names are compatible with SQL and consistent in format.
        df.columns = [re.sub(r"[^a-zA-Z0-9_]", "_", c).lower().strip("_") for c in df.columns]



        # Generate a sanitized table name based on the filename (without extension) and ensure it doesn't conflict with existing table names in the database. If a conflict is found, append a unique suffix to the table name.
        table_name = sanitize_table_name(filename.rsplit(".", 1)[0])
        # Avoid duplicate table names
        existing = UploadedDataset.query.filter_by(table_name=table_name).first()
        if existing:
            table_name = table_name + "_" + str(existing.id + 1)




        # Save to SQLite via SQLAlchemy 
        df.to_sql(table_name, db.engine, if_exists="replace", index=False) 



        # Collect column info 
        inspector = inspect(db.engine)
        cols = [{"name": c["name"], "type": str(c["type"])} for c in inspector.get_columns(table_name)]

        dataset = UploadedDataset(
            name=filename,
            table_name=table_name,
            row_count=len(df),
            columns_json=json.dumps(cols),
        )
        db.session.add(dataset)
        db.session.commit()

        sample = get_sample_values(table_name)
        return jsonify({
            "success": True,
            "table_name": table_name,
            "row_count": len(df),
            "columns": cols,
            "sample": json.loads(sample),
        })
    except Exception as e:
        return jsonify({"error": str(e)}), 500
    finally:
        if os.path.exists(filepath):
            os.remove(filepath)




# route to handle natural language queries. 
# It retrieves the user's question from the request, checks if it's valid, generates a schema context from the uploaded datasets, 
# uses the Groq model to convert the natural language question into a SQL query, 
# executes the SQL query safely against the database, suggests an appropriate visualization based on the query results, 
# saves the query and its results to the history, and returns a JSON response containing the generated SQL, query results, 
# suggested visualization, and any errors that may occur during this process.
@app.route("/query", methods=["POST"])
def query():
    data = request.get_json()
    question = data.get("question", "").strip()
    if not question:
        return jsonify({"error": "Question is required"}), 400

    schema_context = get_schema_context()
    if not schema_context:
        return jsonify({"error": "No datasets uploaded yet. Please upload a CSV or Excel file first."}), 400

    try:
        # Generate SQL
        sql = nl_to_sql(question, schema_context)
        sql = re.sub(r"```sql|```", "", sql).strip()

        # Execute
        columns, rows = run_sql_safe(sql)

        # Suggest chart
        viz = suggest_visualization(question, columns, len(rows))

        # Save to history
        history = QueryHistory(
            question=question,
            sql=sql,
            result_summary=f"{len(rows)} rows, {len(columns)} columns",
            chart_type=viz.get("chartType", "table"),
        )
        db.session.add(history)
        db.session.commit()

        return jsonify({
            "sql": sql,
            "columns": columns,
            "rows": rows,
            "viz": viz,
            "row_count": len(rows),
        })

    except ValueError as e:
        return jsonify({"error": str(e)}), 400
    except Exception as e:
        return jsonify({"error": f"Query failed: {str(e)}", "traceback": traceback.format_exc()}), 500




# Route to list all uploaded datasets, returning their id, name, table name, row count, and columns as a JSON response. 
# This allows the frontend to display the available datasets and their details to the user.
@app.route("/datasets", methods=["GET"])
def list_datasets():
    datasets = UploadedDataset.query.order_by(UploadedDataset.created_at.desc()).all()
    return jsonify([{
        "id": d.id,
        "name": d.name,
        "table_name": d.table_name,
        "row_count": d.row_count,
        "columns": json.loads(d.columns_json) if d.columns_json else [],
    } for d in datasets])




# Route to delete a specific dataset by its ID. 
# It drops the corresponding table from the database and removes the dataset record from the UploadedDataset table, 
# returning a JSON response indicating success or any errors that occur during this process.
@app.route("/datasets/<int:dataset_id>", methods=["DELETE"])
def delete_dataset(dataset_id):
    dataset = UploadedDataset.query.get_or_404(dataset_id)
    try:
        with db.engine.connect() as conn:
            conn.execute(text(f"DROP TABLE IF EXISTS {dataset.table_name}"))
            conn.commit()
        db.session.delete(dataset)
        db.session.commit()
        return jsonify({"success": True})
    except Exception as e:
        return jsonify({"error": str(e)}), 500




# Route to retrieve the query history, returning the most recent 20 queries with their question, generated SQL, chart type, and creation timestamp as a JSON response.
@app.route("/history", methods=["GET"])
def get_history():
    history = QueryHistory.query.order_by(QueryHistory.created_at.desc()).limit(20).all()
    return jsonify([{
        "id": h.id,
        "question": h.question,
        "sql": h.sql,
        "chart_type": h.chart_type,
        "created_at": h.created_at.isoformat() if h.created_at else None,
    } for h in history])




# Route to provide information about sample datasets that users can try. It returns a JSON response containing a list of sample datasets, each with its name, URL, description, and suggested questions that users can ask about the dataset.
@app.route("/sample-data")
def sample_data_info():
    """Return info about sample datasets the user can try."""
    samples = [
        {
            "name": "Superstore Sales",
            "url": "https://www.kaggle.com/datasets/vivek468/superstore-dataset-final",
            "description": "4K rows of retail sales data with regions, categories, profit, discount",
            "suggested_questions": [
                "What are the top 5 products by total sales?",
                "Show monthly sales trend",
                "Which region has the highest profit?",
                "What is the average discount by category?",
            ],
        },
        {
            "name": "Netflix Titles",
            "url": "https://www.kaggle.com/datasets/shivamb/netflix-shows",
            "description": "Netflix movies & shows with ratings, genres, countries",
            "suggested_questions": [
                "How many movies vs TV shows are there?",
                "Top 10 countries by number of titles",
                "What are the most common ratings?",
            ],
        },
        {
            "name": "World Population",
            "url": "https://www.kaggle.com/datasets/iamsouravbanerjee/world-population-dataset",
            "description": "Population by country and year",
            "suggested_questions": [
                "Top 10 most populous countries",
                "Show population growth over years",
            ],
        },
    ]
    return jsonify(samples)


if __name__ == "__main__":
    with app.app_context():
        db.create_all()
    app.run(debug=True)
