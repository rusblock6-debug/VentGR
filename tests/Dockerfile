FROM ventgr-docs:dev
USER root
COPY requirements.lock /tmp/test-requirements.lock
RUN pip install --no-cache-dir --no-compile -r /tmp/test-requirements.lock
USER 10001:10001
