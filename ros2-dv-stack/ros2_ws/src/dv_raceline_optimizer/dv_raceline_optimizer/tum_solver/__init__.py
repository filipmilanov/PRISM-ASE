# Lazy imports — TPH/CasADi may not be installed in all environments.
def run_tum_pipeline(*args, **kwargs):
    from .pipeline import run_tum_pipeline as _run

    return _run(*args, **kwargs)


__all__ = ["run_tum_pipeline"]
