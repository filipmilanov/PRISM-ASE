"""Orchestrate the TUM raceline-optimization pipeline.

Mirrors the non-plotting, non-file-IO portions of the TUM ``main_globaltraj.py``
script but exposes a single in-memory function callable from ``optimizer.py``.
"""

from __future__ import annotations

import math
from pathlib import Path
from typing import Any

import numpy as np

from ..optimizer import VehicleConfig


def _import_tph():
    """Lazy-import trajectory_planning_helpers (may fail outside Docker)."""
    import trajectory_planning_helpers as _tph

    return _tph


def run_tum_pipeline(
    reftrack_imp: np.ndarray,
    objective: str,
    ggv_path: Path,
    ax_max_machines_path: Path,
    vehicle_config: VehicleConfig,
    tum_opts: dict[str, Any] | None = None,
) -> np.ndarray:
    """Run the TUM optimization + velocity-profiling pipeline.

    Args:
        reftrack_imp: ``(N, 4)`` ndarray columns ``[x_m, y_m, w_tr_right_m, w_tr_left_m]``.
        objective: one of ``"shortest_path"``, ``"mincurv"``, ``"mintime"``.
        ggv_path: path to ``ggv.csv`` (created by :func:`.ggv_synthesizer.synthesize_ggv_csvs`).
        ax_max_machines_path: path to ``ax_max_machines.csv``.
        vehicle_config: the PRISM vehicle / optimizer configuration.
        tum_opts: optional TUM-specific tunables (``stepsize_reg``, ``s_reg``, ...).

    Returns:
        ``(M, 7)`` ndarray columns ``[s_m, x_m, y_m, psi_rad, kappa_radpm, vx_mps, ax_mps2]``.
    """
    tph = _import_tph()

    if tum_opts is None:
        tum_opts = {}

    # ---- 1.  Build TUM parameter dict (equivalent to racecar.ini) --------------------
    pars = _build_pars(vehicle_config, tum_opts, objective=objective)

    # ---- 2.  Smooth & interpolate track (spline approximation) -----------------------
    reftrack_interp = tph.spline_approximation.spline_approximation(
        track=reftrack_imp,
        k_reg=pars["reg_smooth_opts"]["k_reg"],
        s_reg=pars["reg_smooth_opts"]["s_reg"],
        stepsize_prep=pars["stepsize_opts"]["stepsize_prep"],
        stepsize_reg=pars["stepsize_opts"]["stepsize_reg"],
        debug=False,
    )

    # ---- 3.  Compute splines & normal vectors ----------------------------------------
    refpath_cl = np.vstack((reftrack_interp[:, :2], reftrack_interp[0, :2]))
    coeffs_x, coeffs_y, a_interp, normvec_normalized = tph.calc_splines.calc_splines(
        path=refpath_cl,
    )

    # ---- 4.  Validate normals -------------------------------------------------------
    if tph.check_normals_crossing.check_normals_crossing(
        track=reftrack_interp,
        normvec_normalized=normvec_normalized,
        horizon=10,
    ):
        raise RuntimeError(
            "TUM pipeline: spline normals cross — increase s_reg or check track widths"
        )

    # ---- 5.  Optimize ----------------------------------------------------------------
    # ``mintime`` may re-grid the reference track (non-regular sampling when
    # ``step_non_reg > 0``); in that case ``alpha_opt`` is expressed relative to
    # the *returned* reftrack/normals, not the input ones.  We therefore use the
    # reftrack/normvectors handed back by the dispatcher for every downstream
    # step, exactly as TUM's ``main_globaltraj`` does.  For shortest_path/mincurv
    # (and mintime with ``step_non_reg == 0``) these are identical to the inputs.
    alpha_opt, reftrack_opt, normvec_opt = _dispatch_optimizer(
        objective=objective,
        reftrack=reftrack_interp,
        normvectors=normvec_normalized,
        a_interp=a_interp,
        pars=pars,
        coeffs_x=coeffs_x,
        coeffs_y=coeffs_y,
    )

    # ---- 6.  Interpolate raceline to fine resolution ---------------------------------
    (
        raceline_interp,
        _a_opt,
        coeffs_x_opt,
        coeffs_y_opt,
        spline_inds_opt,
        t_vals_opt,
        s_points_opt,
        _spline_lengths_opt,
        el_lengths_opt,
    ) = tph.create_raceline.create_raceline(
        refline=reftrack_opt[:, :2],
        normvectors=normvec_opt,
        alpha=alpha_opt,
        stepsize_interp=pars["stepsize_opts"]["stepsize_interp_after_opt"],
    )

    # ---- 7.  Heading & curvature (analytic) ------------------------------------------
    psi_vel_opt, kappa_opt = tph.calc_head_curv_an.calc_head_curv_an(
        coeffs_x=coeffs_x_opt,
        coeffs_y=coeffs_y_opt,
        ind_spls=spline_inds_opt,
        t_spls=t_vals_opt,
    )

    # ---- 8.  Velocity profile --------------------------------------------------------
    # NOTE: the velocity profile is (re)computed here from the GGV diagram for
    # *all* objectives — including ``mintime``, whose OCP already produces a
    # time-optimal speed.  This mirrors TUM's ``recalc_vel_profile_by_tph=True``
    # path: only the raceline *geometry* is taken from the optimizer, while the
    # speed comes from a forward/backward acceleration-limited pass over the GGV.
    # Combined long/lat grip coupling is governed by ``dyn_model_exp`` (1.0 ==
    # the diamond/sum model), since the synthesized GGV stores a flat lateral cap.
    ggv, ax_max_machines = tph.import_veh_dyn_info.import_veh_dyn_info(
        ggv_import_path=str(ggv_path),
        ax_max_machines_import_path=str(ax_max_machines_path),
    )

    vx_profile_opt = tph.calc_vel_profile.calc_vel_profile(
        ggv=ggv,
        ax_max_machines=ax_max_machines,
        v_max=pars["veh_params"]["v_max"],
        kappa=kappa_opt,
        el_lengths=el_lengths_opt,
        closed=True,
        filt_window=pars["vel_calc_opts"]["vel_profile_conv_filt_window"],
        dyn_model_exp=pars["vel_calc_opts"]["dyn_model_exp"],
        drag_coeff=pars["veh_params"]["dragcoeff"],
        m_veh=pars["veh_params"]["mass"],
    )

    # ---- 9.  Acceleration profile ----------------------------------------------------
    vx_cl = np.append(vx_profile_opt, vx_profile_opt[0])
    ax_profile_opt = tph.calc_ax_profile.calc_ax_profile(
        vx_profile=vx_cl,
        el_lengths=el_lengths_opt,
        eq_length_output=False,
    )

    # ---- 10.  Assemble final trajectory ndarray -------------------------------------
    trajectory = np.column_stack(
        (
            s_points_opt,
            raceline_interp,
            psi_vel_opt,
            kappa_opt,
            vx_profile_opt,
            ax_profile_opt,
        )
    )
    return trajectory


# ---------------------------------------------------------------------------
#  Internal helpers
# ---------------------------------------------------------------------------

def _build_pars(
    cfg: VehicleConfig,
    tum_opts: dict[str, Any],
    objective: str = "mincurv",
) -> dict[str, Any]:
    """Build a TUM ``pars`` dictionary from our ``VehicleConfig`` + tunables."""

    raw_vehicle = cfg.raw.get("vehicle", {})
    raw_optimizer = cfg.raw.get("optimizer", {})

    # Derived physical quantities
    wheel_base = cfg.wheel_base_m
    curvlim = math.tan(float(cfg.max_steer_rad)) / max(float(wheel_base), 1e-6)
    dragcoeff = (
        0.5 * 1.225 * float(raw_vehicle.get("drag_coefficient", 0.85))
        * float(raw_vehicle.get("frontal_area_m2", 0.85))
    )
    veh_length = float(raw_vehicle.get("vehicle_length_m", 1.80))
    veh_mass = float(raw_vehicle.get("mass_kg", 250.0))
    width_opt = float(cfg.vehicle_width_m) + 2.0 * float(cfg.safety_margin_m)
    track_width = float(raw_vehicle.get("track_width_m", 1.20))
    tire_mu = float(raw_vehicle.get("tire_friction_mu", 1.25))

    pars: dict[str, Any] = {}

    # --- shared ---
    pars["veh_params"] = {
        "v_max": float(cfg.v_max_mps),
        "width": float(cfg.vehicle_width_m),
        "mass": veh_mass,
        "length": veh_length,
        "curvlim": curvlim,
        "dragcoeff": dragcoeff,
        "g": 9.81,
    }

    pars["stepsize_opts"] = {
        "stepsize_prep": float(getattr(cfg, "sample_ds_m", 1.0)),
        "stepsize_reg": float(tum_opts.get("stepsize_reg", 3.0)),
        "stepsize_interp_after_opt": float(
            tum_opts.get("stepsize_interp_after_opt", 2.0)
        ),
    }

    pars["reg_smooth_opts"] = {
        "k_reg": int(tum_opts.get("k_reg", 3)),
        "s_reg": int(tum_opts.get("s_reg", 10)),
    }

    pars["vel_calc_opts"] = {
        "dyn_model_exp": float(tum_opts.get("dyn_model_exp", 1.0)),
        "vel_profile_conv_filt_window": int(
            tum_opts.get("vel_profile_conv_filt_window", 3)
        ),
    }

    # --- optim_opts: baseline (used by shortest_path / mincurv) ---
    pars["optim_opts"] = {"width_opt": width_opt}

    # --- mintime-specific blocks ---
    if objective == "mintime":
        mintime_raw = raw_optimizer.get("tum", {})
        mintime_raw_mintime = mintime_raw.get("mintime", {})

        # curv_calc_opts
        pars["curv_calc_opts"] = {
            "d_preview_curv": float(
                mintime_raw_mintime.get("d_preview_curv", 2.0)
            ),
            "d_review_curv": float(
                mintime_raw_mintime.get("d_review_curv", 2.0)
            ),
            "d_preview_head": float(
                mintime_raw_mintime.get("d_preview_head", 1.0)
            ),
            "d_review_head": float(
                mintime_raw_mintime.get("d_review_head", 1.0)
            ),
        }

        # Extend optim_opts with mintime entries
        pars["optim_opts"].update(
            {
                "penalty_delta": float(
                    mintime_raw_mintime.get("penalty_delta", 10.0)
                ),
                "penalty_F": float(
                    mintime_raw_mintime.get("penalty_F", 0.01)
                ),
                "mue": tire_mu,
                "n_gauss": int(mintime_raw_mintime.get("n_gauss", 5)),
                "dn": float(mintime_raw_mintime.get("dn", 0.25)),
                "limit_energy": False,
                "energy_limit": 2.0,
                "safe_traj": False,
                "ax_pos_safe": None,
                "ax_neg_safe": None,
                "ay_safe": None,
                "w_tr_reopt": 2.0,
                "w_veh_reopt": 1.6,
                "w_add_spl_regr": 0.2,
                "step_non_reg": int(
                    mintime_raw_mintime.get("step_non_reg", 0)
                ),
                "eps_kappa": float(
                    mintime_raw_mintime.get("eps_kappa", 1e-3)
                ),
                "var_friction": None,
                "warm_start": False,
            }
        )

        # vehicle_params_mintime
        wb_front = wheel_base * 0.52
        wb_rear = wheel_base * 0.48
        pars["vehicle_params_mintime"] = {
            "wheelbase": wheel_base,
            "wheelbase_front": wb_front,
            "wheelbase_rear": wb_rear,
            "track_width_front": track_width,
            "track_width_rear": track_width,
            "cog_z": 0.25,
            "I_z": veh_mass * 0.8,
            "liftcoeff_front": dragcoeff * 0.35,
            "liftcoeff_rear": dragcoeff * 0.65,
            "k_brake_front": 0.6,
            "k_drive_front": 0.0,
            "k_roll": 0.5,
            "t_delta": 0.2,
            "t_drive": 0.05,
            "t_brake": 0.05,
            "power_max": float(raw_vehicle.get("drive_force_max_n", 1400.0))
            * float(cfg.v_max_mps)
            * 0.5,
            "f_drive_max": float(
                raw_vehicle.get("drive_force_max_n", 1400.0)
            ),
            "f_brake_max": float(
                raw_vehicle.get("brake_force_max_n", 2600.0)
            ),
            "delta_max": float(cfg.max_steer_rad),
        }

        # tire_params_mintime
        pars["tire_params_mintime"] = {
            "c_roll": 0.013,
            "f_z0": veh_mass * 9.81 / 4.0,
            "B_front": 10.0,
            "C_front": 2.5,
            "eps_front": -0.1,
            "E_front": 1.0,
            "B_rear": 10.0,
            "C_rear": 2.5,
            "eps_rear": -0.1,
            "E_rear": 1.0,
        }

        # pwr_params_mintime (power behavior disabled by default)
        pars["pwr_params_mintime"] = {
            "pwr_behavior": False,
            "simple_loss": True,
            "T_env": 30,
            "T_mot_ini": 30,
            "T_batt_ini": 30,
            "T_inv_ini": 30,
            "T_cool_mi_ini": 30,
            "T_cool_b_ini": 30,
            "r_wheel": 0.18,  # [FSDS] CarWheel ShapeRadius = 18 cm
            "R_i_sumo": 0.001,
            "R_i_simple": 0.125,
            "R_i_offset": 0.0013871,
            "R_i_slope": 7.5133e-6,
            "V_OC_simple": 700,
            "SOC_ini": 0.4,
            "C_batt": 41.0,
            "N_cells_serial": 176,
            "N_cells_parallel": 3,
            "temp_mot_max": 170.0,
            "temp_batt_max": 50.0,
            "temp_inv_max": 100.0,
            "N_machines": 2,
            "transmission": 6.25,
            "MotorConstant": 0.465,
            "C_therm_machine": 7567.2,
            "C_therm_inv": 7567.2,
            "C_therm_cell": 824.0,
            "C_TempCopper": 0.004041,
            "m_therm_fluid_mi": 5,
            "m_therm_fluid_b": 5,
            "R_Phase": 0.0105,
            "r_rotor_int": 0.03,
            "r_rotor_ext": 0.087,
            "r_stator_int": 0.088,
            "r_stator_ext": 0.121,
            "l_machine": 0.055,
            "A_cool_inflate_machine": 3.0,
            "A_cool_inv": 0.3969,
            "A_cool_rad": 5.0,
            "k_iro": 45.0,
            "h_air": 50.0,
            "h_air_gap": 60.0,
            "h_fluid_mi": 5000.0,
            "c_heat_fluid": 4181.0,
            "flow_rate_inv": 0.2,
            "flow_rate_rad": 0.2,
            "machine_simple_a": -0.000027510784764,
            "machine_simple_b": 1.046187222759047,
            "machine_simple_c": 1.001964003837042,
            "V_ref": 600.0,
            "I_ref": 450.0,
            "V_ce_offset": 0.8,
            "V_ce_slope": 0.0036,
            "E_on": 0.022,
            "E_off": 0.057,
            "E_rr": 0.04,
            "f_sw": 12000.0,
            "inverter_simple_a": -0.000707138661579,
            "inverter_simple_b": 1.139958410466637,
            "inverter_simple_c": 1.004970807882952,
        }

    return pars


def _dispatch_optimizer(
    objective: str,
    reftrack: np.ndarray,
    normvectors: np.ndarray,
    a_interp: np.ndarray,
    pars: dict[str, Any],
    coeffs_x: np.ndarray,
    coeffs_y: np.ndarray,
) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Call the appropriate TPH (or vendored) optimizer.

    Returns ``(alpha_opt, reftrack, normvectors)``.  ``shortest_path`` and
    ``mincurv`` leave the reference track / normals untouched, so the inputs are
    returned verbatim.  ``mintime`` may re-grid the track (non-regular sampling),
    in which case ``alpha_opt`` is relative to the *returned* reftrack/normals,
    which must be threaded into ``create_raceline``.
    """

    tph = _import_tph()

    if objective == "shortest_path":
        alpha_opt = tph.opt_shortest_path.opt_shortest_path(
            reftrack=reftrack,
            normvectors=normvectors,
            w_veh=pars["optim_opts"]["width_opt"],
            print_debug=False,
        )
        return alpha_opt, reftrack, normvectors

    if objective == "mincurv":
        alpha_opt = tph.opt_min_curv.opt_min_curv(
            reftrack=reftrack,
            normvectors=normvectors,
            A=a_interp,
            kappa_bound=pars["veh_params"]["curvlim"],
            w_veh=pars["optim_opts"]["width_opt"],
            print_debug=False,
            plot_debug=False,
        )[0]
        return alpha_opt, reftrack, normvectors

    if objective == "mintime":
        # Import-only-when-used so CasADi is not required for mincurv/shortest_path.
        from .mintime.opt_mintime import opt_mintime  # type: ignore[import-untyped]

        alpha_opt, _v_opt, reftrack_opt, _a_tmp, normvec_opt = opt_mintime(
            reftrack=reftrack,
            coeffs_x=coeffs_x,
            coeffs_y=coeffs_y,
            normvectors=normvectors,
            pars=pars,
            tpamap_path="",
            tpadata_path="",
            export_path="",
            print_debug=False,
            plot_debug=False,
        )
        return alpha_opt, reftrack_opt, normvec_opt

    raise ValueError(f"Unknown objective: {objective}")


