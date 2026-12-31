import { PHYSICS_CONSTANTS } from "../physics.config";

export const DISK_CHUNK = `
  // Accretion Disk Physics & Rendering
  // Inputs:
  //   p: current ray position (vec3)
  //   ro: ray origin (vec3)
  //   r: current radius from BH center
  //   isco: innermost stable circular orbit
  //   M: black hole mass
  //   a: black hole spin parameter
  //   dt: integration step size (for density integration)
  //   accumulatedColor: (inout)
  //   accumulatedAlpha: (inout)

  void sample_accretion_disk(
      vec3 p, vec3 p_prev, vec3 ro, vec3 v, float r, float isco, float M, float a, float dt, float rs,
      inout vec3 accumulatedColor, inout float accumulatedAlpha
  ) {
      if (u_show_redshift < 0.5) {
          // Plane-Crossing Detection (eliminates holes from step-skipping)
          bool crossedEquator = (p_prev.y * p.y < 0.0);
          
          vec3 sampleP = p;
          if (crossedEquator) {
              float t = abs(p_prev.y) / max(0.0001, abs(p_prev.y) + abs(p.y));
              sampleP = mix(p_prev, p, t);
          } else if (abs(p_prev.y) < abs(p.y)) {
              sampleP = p_prev; // the end of the step nearer the middle of the disc, where most of its gas is
          }
          
          // Follow the ray on to the middle of the disc, so every step through it reads the same spot of its
          // pattern. Read where each step happens to end, the pattern broke up into dots.
          float reach = max(abs(p_prev.y), abs(p.y)) < 0.25 * length(p.xz) ? 2.5 * dt : 0.0;
          float level = abs(v.y) > 1e-4 ? clamp(-sampleP.y / v.y, -reach, reach) : 0.0;
          bool near = abs(sampleP.y) < max(length(sampleP) * min(u_disk_scale_height, 0.45), 0.08 * length(sampleP));
          sampleP += v * level;

          float sampleR = length(sampleP);
          
          float effectiveScaleHeight = min(u_disk_scale_height, ${PHYSICS_CONSTANTS.accretion.diskHeightMultiplier.toFixed(3)});

          float diskInner = isco;
          // PRD §2.2: outer edge = 4.5 * rs (Schwarzschild radius rs = 2*M)
          float diskOuter = max(M * u_disk_size, max(diskInner * 1.1, rs * 4.5));

          if((near || crossedEquator) && sampleR > diskInner && sampleR < diskOuter) {

              float samplesDiskHeight = sampleR * effectiveScaleHeight;
              // The disc is thinner than a step is long. So the gas along the step is added up exactly,
              // not guessed from one point: guessing left the disc covered in grain.
              float thin = max(0.001, samplesDiskHeight * ${PHYSICS_CONSTANTS.accretion.densityFalloff.toFixed(2)});
              float y0 = p_prev.y, y1 = p.y;
              float heightFalloff = abs(y1 - y0) < 0.02 * thin
                ? exp(-abs(y1) / thin)
                : thin * (sign(y1) * (1.0 - exp(-abs(y1) / thin)) - sign(y0) * (1.0 - exp(-abs(y0) / thin))) / (y1 - y0);
              float radialFalloff = smoothstep(diskOuter, diskInner, sampleR);
              // Fade to alpha=0 at outer edge
              float edgeFade = smoothstep(diskOuter, diskOuter * 0.88, sampleR);
              // Gas right in front of the camera thins out, so falling in never becomes a blank wall
              float clearing = smoothstep(0.0, 0.4 * length(ro), distance(sampleP, ro));
              float envelope = heightFalloff * radialFalloff * edgeFade * clearing;
              if (envelope < 0.002) return; // too thin to see: spend nothing on its texture

              float sqrt_M_phase = sqrt(M);
              float signSpinPhase = sign(u_spin + 1e-8);
              float OmegaPhase = (signSpinPhase * sqrt_M_phase) / (sampleR * sqrt(sampleR) + a * sqrt_M_phase);
              float rotAngle = OmegaPhase * u_time * ${PHYSICS_CONSTANTS.accretion.timeScale.toFixed(2)} * 10.0;
              mat2 rotPhase = mat2(cos(rotAngle), -sin(rotAngle), sin(rotAngle), cos(rotAngle));
              
              // Gas drawn out along its orbit: long round the disk, fine across it. Going round a circle in
              // noise space instead of using the angle itself leaves no seam.
              vec2 around = normalize(sampleP.xz) * rotPhase;
              float across = log(sampleR / diskInner);
              float lift = sampleP.y / max(0.001, samplesDiskHeight);
              vec3 flow = vec3(around * ${PHYSICS_CONSTANTS.accretion.streakLength.toFixed(2)}, across * ${PHYSICS_CONSTANTS.accretion.streakFineness.toFixed(2)} + lift * 1.6);
              // How many strands fall within one pixel. Past about one they would break up into dots, so they blend instead.
              float crowd = distance(sampleP, ro) * ${PHYSICS_CONSTANTS.accretion.streakFineness.toFixed(2)} / (1.5 * min(u_resolution.x, u_resolution.y) * max(0.03, abs(v.y)) * sampleR);
              float broad = noise(flow);
              flow.z += broad * 1.7; // the broad streams bend the fine ones, which is what tears them
              float fine = mix(noise(flow * vec3(2.1, 2.1, 3.1) + 17.0), 0.5, smoothstep(0.35, 1.1, crowd * 3.1));
              float wisps = mix(noise(flow * vec3(4.6, 4.6, 8.3) + 41.0), 0.5, smoothstep(0.35, 1.1, crowd * 8.3));
              float streak = broad * 0.36 + fine * 0.36 + wisps * 0.28;
              // Close to the hole the gas is one solid white band; further out it is torn into burning strands
              float torn = smoothstep(0.12, 0.50, (sampleR - diskInner) / (diskOuter - diskInner));
              float turbulence = mix(0.68 + 0.30 * (streak - 0.5), 0.05 + 0.95 * smoothstep(0.28 + 0.12 * torn, 0.76, streak), torn);

              float baseDensity = turbulence * envelope;

              if (baseDensity > 0.001) {
                  float r2 = sampleR * sampleR;
                  float sqrt_M = sqrt(M);
                  float signSpin = sign(u_spin + 1e-8);
                  float Omega = (signSpin * sqrt_M) / (sampleR * sqrt(sampleR) + a * sqrt_M);

                  float g_tt     = -(1.0 - 2.0 * M / sampleR);
                  float g_tphi   = -2.0 * M * a / sampleR;
                  float g_phiphi = r2 + a*a + 2.0 * M * a*a / sampleR;

                  float u_t_sq = -(g_tt + 2.0 * Omega * g_tphi + Omega * Omega * g_phiphi);
                  float u_t = 1.0 / sqrt(max(1e-6, u_t_sq));

                  float L_photon = p.z * v.x - p.x * v.z;
                  float delta = 1.0 / max(0.01, u_t * (1.0 - Omega * L_photon));

#ifdef ENABLE_DOPPLER
                  // PRD §2.2: Doppler beaming — approaching side (left) up, receding side dim
                  // delta encodes direction: >1 = approaching, <1 = receding
                  // The full 3.5 leaves one side almost dark; the film held it back, and so do we.
                  float beaming = max(0.01, pow(delta, 1.7));
#else
                  float beaming = 1.0;
#endif
                  float isco_r = clamp(isco / sampleR, 0.0, 1.0);
                  float nt_factor = max(0.0, 1.0 - sqrt(isco_r));
                  float radialTempGradient = pow(isco_r, 0.75) * pow(nt_factor, 0.25);
                  float temperature = u_disk_temp * radialTempGradient * delta;

                  // The original's run of colours, white-hot to deep rust. The gas is brighter here, which would turn its amber and
                  // gold lemon yellow, so those two lean further towards its orange.
                  float radialT = clamp((sampleR - diskInner) / max(1e-4, diskOuter - diskInner), 0.0, 1.0);
                  radialT = pow(radialT, 0.62); // the white keeps to the inner edge, and most of the disc burns orange
                  vec3 c0 = vec3(1.000, 0.961, 0.878); // white-hot
                  vec3 c1 = mix(vec3(1.000, 0.640, 0.350), vec3(1.000, 0.570, 0.380), u_haze); // amber, nearer peach close in
                  vec3 c2 = mix(vec3(1.000, 0.385, 0.080), vec3(1.000, 0.370, 0.180), u_haze); // gold-orange
                  vec3 c3 = vec3(1.000, 0.420, 0.102); // orange
                  vec3 c4 = vec3(0.545, 0.102, 0.000); // deep rust

                  vec3 gargantua;
                  if      (radialT < 0.25) gargantua = mix(c0, c1, radialT * 4.0);
                  else if (radialT < 0.50) gargantua = mix(c1, c2, (radialT - 0.25) * 4.0);
                  else if (radialT < 0.75) gargantua = mix(c2, c3, (radialT - 0.50) * 4.0);
                  else                     gargantua = mix(c3, c4, (radialT - 0.75) * 4.0);

                  // Blend physical blackbody with cinematic Gargantua palette
                  vec3 bbColor = blackbody(temperature);
                  vec3 diskColor = mix(bbColor, gargantua * max(0.001, length(bbColor)), 0.85) * beaming;

                  // Dust between the streams still blocks light but gives little, more so further out
                  float dust = smoothstep(0.34, 0.60, fine * 0.6 + wisps * 0.4);
                  diskColor *= mix(1.0, mix(0.16, 1.30, dust), smoothstep(0.02, 0.30, radialT) * 0.9);

                  // The inner edge outshines everything: far past white, so the glow has something to spread
                  diskColor *= 1.10 + 3.6 * exp(-1.5 * max(0.0, sampleR / diskInner - 1.0));

                  float density = baseDensity * u_disk_density * 0.12 * dt;

                  accumulatedColor += diskColor * density * (1.0 - accumulatedAlpha);
                  accumulatedAlpha += density;
              }
          }
      }
  }

  void sample_relativistic_jets(
      vec3 p, vec3 v, float r, float rh, float dt,
      inout vec3 accumulatedColor, inout float accumulatedAlpha
  ) {
      // Jets align with spin axis (Y-axis)
      float jetVerticalPos = abs(p.y);
      if (jetVerticalPos > rh * 1.8 && jetVerticalPos < MAX_DIST * 0.8) {
          float jetRadialDist = length(p.xz);
          float jetWidth = 1.0 + jetVerticalPos * 0.15;

          if (jetRadialDist < jetWidth * 2.0) {
              float radialFalloff = exp(-(jetRadialDist * jetRadialDist) / (jetWidth * 0.5));
              float lengthFalloff = exp(-jetVerticalPos * 0.05);

              float flowCombined = p.y * 2.0 - u_time * 8.0;
              vec3 uvJet = vec3(p.x, flowCombined, p.z);
              float noiseVal = noise(uvJet * 0.5) * 0.6 + noise(uvJet * 1.5) * 0.4;

              float jetDensity = radialFalloff * lengthFalloff * max(0.0, noiseVal - 0.2);

              if (jetDensity > 0.001) {
                  float jetVel = 0.92 * sign(p.y);
                  vec3 jetVelVec = vec3(0.0, jetVel, 0.0);

                  float cosThetaJet = dot(normalize(jetVelVec), -v);
                  float betaJet = abs(jetVel);
                  float gammaJet = 1.0 / sqrt(1.0 - betaJet * betaJet);
                  float deltaJet = 1.0 / (gammaJet * (1.0 - betaJet * cosThetaJet));
                  float beamingJet = pow(deltaJet, 3.5);

                  vec3 baseJetColor = vec3(0.4, 0.7, 1.0);
                  vec3 jetEmission = baseJetColor * jetDensity * 0.05 * beamingJet * dt;

                  accumulatedColor += jetEmission * (1.0 - accumulatedAlpha);
                  accumulatedAlpha += jetDensity * 0.05 * dt;
              }
          }
      }
  }
`;
