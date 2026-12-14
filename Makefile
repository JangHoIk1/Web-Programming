PY ?= python3

.PHONY: test lint demo html

test:
	$(PY) -m pytest

demo:
	PYTHONPATH=src $(PY) -m ifs_lens analyze examples/qemu-aarch64.build --sysroot examples/sysroot-fixture

html:
	PYTHONPATH=src $(PY) -m ifs_lens analyze examples/broken/ifs-aarch64-broken.build \
		--sysroot examples/sysroot-fixture --max-size 1M --html build/report.html

lint:
	$(PY) -m compileall -q src tests tools
