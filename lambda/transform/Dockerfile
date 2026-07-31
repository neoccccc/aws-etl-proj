FROM public.ecr.aws/lambda/python:3.12

# Copy and install Python dependencies
COPY requirements.txt /var/task/
RUN pip install --no-cache-dir -r /var/task/requirements.txt

# Copy function code
COPY handler.py /var/task/

# Set the Lambda handler (module.function)
CMD ["handler.handler"]
