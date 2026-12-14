"""Resolution tests: the search order mkifs documents, piece by piece."""

import os

from ifs_lens.resolve import default_target_dirs, expand_search_attr, resolve


def touch(path):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as handle:
        handle.write("x")
    return path


def test_absolute_path_is_used_as_is(tmp_path):
    real = touch(str(tmp_path / "bin" / "tool"))
    result = resolve(real, cwd=str(tmp_path), search_paths=[], target_dirs=[])
    assert result.found and result.via == "absolute" and result.path == real


def test_relative_path_with_a_separator_tries_cwd_first(tmp_path):
    real = touch(str(tmp_path / "lib" / "libc.so"))
    result = resolve("lib/libc.so", cwd=str(tmp_path), search_paths=["/nonexistent"], target_dirs=[])
    assert result.found and result.via == "cwd" and result.path == real


def test_bare_name_goes_to_the_search_attribute(tmp_path):
    search_dir = tmp_path / "search"
    real = touch(str(search_dir / "libc.so"))
    result = resolve("libc.so", cwd=str(tmp_path), search_paths=[str(search_dir)], target_dirs=[])
    assert result.found and result.via == "search" and result.path == real


def test_falls_back_to_the_qnx_target_paths(tmp_path):
    sysroot = str(tmp_path / "target")
    real = touch(os.path.join(sysroot, "aarch64le", "lib", "libc.so"))
    dirs = default_target_dirs(sysroot, "aarch64le", "aarch64")
    result = resolve("libc.so", cwd=str(tmp_path), search_paths=[], target_dirs=dirs)
    assert result.found and result.via == "qnx_target" and result.path == real


def test_missing_file_reports_every_place_it_looked(tmp_path):
    sysroot = str(tmp_path / "target")
    dirs = default_target_dirs(sysroot, "aarch64le", "aarch64")
    result = resolve("ghost", cwd=str(tmp_path), search_paths=["/opt/one"], target_dirs=dirs)
    assert result.found is False
    assert len(result.tried) == 1 + len(dirs)
    assert result.tried[0] == "/opt/one/ghost"


def test_default_search_order_matches_the_mkifs_reference(tmp_path):
    dirs = default_target_dirs(str(tmp_path), "aarch64le", "aarch64")
    relative = [os.path.relpath(directory, str(tmp_path)) for directory in dirs]
    assert relative[0] == os.path.join("aarch64le", "sbin")
    assert relative[2] == os.path.join("aarch64le", "boot", "sys")
    assert relative[3] == os.path.join("aarch64", "boot", "sys")
    assert relative[-1] == os.path.join("aarch64le", "usr", "lib")


def test_no_sysroot_means_no_target_search_paths():
    assert default_target_dirs(None, "aarch64le", "aarch64") == []


def test_directory_inclusion_is_marked():
    import tempfile

    with tempfile.TemporaryDirectory() as root:
        directory = os.path.join(root, "images")
        os.makedirs(directory)
        result = resolve(directory, cwd=root)
        assert result.found and result.is_dir


def test_search_attribute_is_split_on_colons():
    assert expand_search_attr("/a:/b::/c") == ["/a", "/b", "/c"]
